import {sendCode} from "../services/identity.js";
import {subjectsFor} from "../../shared/learningMap.js";
import {quizzes} from "../../src/data/quizzes/rateOfChange.js";
import AIChat from "../models/AIChat.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../app.js';
import { academicStreams } from '../../shared/academicStreams.js';
import { validateSignupInput } from '../validation/authValidation.js';
import { connectTestDatabase, clearTestCollections, disconnectTestDatabase } from './helpers/testDatabase.js';
import User from '../models/User.js';
import SchoolCoupon from '../models/SchoolCoupon.js';
import Membership from '../models/Membership.js';

const student = { fullName: 'طالب تجربة', email: 'student@example.invalid', password: 'Original-password-1', birthDate: '2008-05-10', stream: 'scientific', city: 'نابلس' };

test('registration validates all six streams, real calendar dates, and bcrypt password limits', () => {
  for (const password of ['Password عربي 123', 'Password 123', 'كلمةمرور123456']) assert.throws(() => validateSignupInput({ ...student, password }), { code: 'INVALID_PASSWORD_FORMAT' });
  for (const { value } of academicStreams) assert.equal(validateSignupInput({ ...student, stream: value }).stream, value);
  for (const update of [{ stream: 'unknown' }, { birthDate: '2020-02-31' }, { birthDate: '2099-01-01' }, { birthDate: '' }, { password: 'x'.repeat(73) }, { fullName: 'x' }]) {
    assert.throws(() => validateSignupInput({ ...student, ...update }), { code: 'VALIDATION_ERROR' });
  }
});

test('repeated authentication attempts are rate limited', async () => {
  const app = createApp();
  for (let index = 0; index < 30; index++) assert.equal((await request(app).post('/api/auth/login').send({ email: 'invalid', password: '' })).status, 400);
  const blocked = await request(app).post('/api/auth/login').send({ email: 'invalid', password: '' });
  assert.equal(blocked.status, 429); assert.equal(blocked.body.code, 'AUTH_RATE_LIMITED'); assert.ok(blocked.headers['retry-after']);
});

test('real database: verified signup, saved student profile, discount coupon and login', { skip: !process.env.MONGO_URI_TEST, timeout: 120000 }, async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET ||= crypto.randomBytes(32).toString('hex');
  try {
    await connectTestDatabase();
    await Promise.all([User.init(), SchoolCoupon.init()]);
    await clearTestCollections();
    const app = createApp();
    await SchoolCoupon.create([
      { code: 'PARTNER-20', schoolName: 'مدرسة التجربة', discountPercent: 20 },
      { code: 'EXPIRED-20', schoolName: 'مدرسة التجربة', discountPercent: 20, expiresAt: new Date(0) },
      { code: 'INACTIVE-20', schoolName: 'مدرسة التجربة', discountPercent: 20, active: false }
    ]);
    let user, token;
    await t.test('invalid coupons are rejected and valid discounts are controlled by the server', async () => {
      for (const schoolCode of ['BAD-CODE', 'EXPIRED-20', 'INACTIVE-20']) {
        let code;
        await sendCode(student.email,async value=>{code=value});
        const invalid = await request(app).post('/api/auth/verify').send({ ...student, schoolCode,code });
        assert.equal(invalid.status, 400); assert.equal(invalid.body.code, 'INVALID_SCHOOL_CODE');
      }
      let code;
      await sendCode(student.email,async value=>{code=value});
      await assert.rejects(sendCode(student.email,async()=>{}),{code:"WAIT"});
      await request(app).post('/api/auth/login').send(student).expect(401);
      await request(app).post('/api/auth/verify').send({...student,code:"000000"}).expect(400);
      const payload={...student,code,schoolCode:" partner-20 ",discountPercent:99,subscriptionTier:"yearly"};
      const verified=await request(app).post('/api/auth/verify').send(payload).expect(201);
      assert.ok(verified.body.verified && verified.body.token && verified.body.currentWorkspace);
      assert.equal(verified.body.user.email,student.email);
      assert.equal(verified.body.user.passwordHash,undefined);
      await request(app).get('/api/auth/me').auth(verified.body.token,{type:'bearer'}).expect(200);
      await request(app).post('/api/auth/verify').send(payload).expect(400);
      const response=await request(app).post('/api/auth/login').send(student);
      assert.equal(response.body.user.subscription.tier,"free");
      assert.equal(response.status, 200); assert.ok(response.body.token); assert.ok(response.body.currentWorkspace);
      assert.equal(response.body.user.schoolBenefit.discountPercent, 20);
      assert.equal(response.body.requiresEmailVerification, undefined);
      assert.equal(response.body.user.passwordHash, undefined);
      token = response.body.token;
      user = await User.findOne({ email: student.email });
      assert.equal(user.birthDate.toISOString().slice(0, 10), student.birthDate);
      assert.equal(user.stream, student.stream); assert.equal(user.fullName, student.fullName);
      assert.equal(user.passwordHash, undefined);
      assert.equal(await Membership.countDocuments({ userId: user._id }), 1);
    });
    await t.test('login works immediately and me returns the persisted student identity', async () => {
      const login = await request(app).post('/api/auth/login').send({ email: ' STUDENT@EXAMPLE.INVALID ', password: student.password });
      assert.equal(login.status, 200); assert.ok(login.body.token);
      const me = await request(app).get('/api/auth/me').auth(token, { type: 'bearer' });
      assert.equal(me.status, 200); assert.equal(me.body.user.email, student.email);
      assert.equal(me.body.user.fullName, student.fullName); assert.equal(me.body.user.stream, student.stream);
      assert.equal(me.body.user.birthDate.slice(0, 10), student.birthDate);
      assert.equal(me.body.user.passwordHash, undefined);
      assert.equal((await request(app).post('/api/auth/signup').send(student)).status, 409);
      assert.equal((await request(app).post('/api/auth/login').send({ ...student, password: 'Incorrect-password' })).status, 401);
    });
    await t.test('existing bcrypt hashes still authenticate without a password migration', async () => {
      // Test vector generated using the previous bcryptjs cost-12 implementation.
      const legacy = '$2a$12$3WvnsMMUU2MWAeWvsoxhz.aVuek4J2Rq/dvwd0ddxk45HEXevKO4O';
      const { passwordHash } = await User.findById(user._id).select('+passwordHash');
      try {
        for (const originalHash of [legacy, '$2y$' + legacy.slice(4)]) {
          await User.updateOne({ _id: user._id }, { $set: { passwordHash: originalHash } });
          const response = await request(app).post('/api/auth/login').send({ email: student.email, password: 'Legacy-fixture-compat-7' });
          assert.equal(response.status, 200);
          assert.ok(response.body.token);
        }
      } finally {
        await User.updateOne({ _id: user._id }, { $set: { passwordHash } });
      }
    });
    await t.test("same display name, separate sessions, completion and idempotent quiz",async()=>{
      let blockedCode;
      const blocked={...student,email:"blocked@example.invalid"};
      await sendCode(blocked.email,async value=>{blockedCode=value});
      for(let i=0;i<5;i++)await request(app).post("/api/auth/verify").send({...blocked,code:"000000"}).expect(400);
      await request(app).post("/api/auth/verify").send({...blocked,code:blockedCode}).expect(400);
      const other={...student,email:"second@example.invalid"};
      let code;
      await sendCode(other.email,async value=>{code=value});
      await request(app).post("/api/auth/verify").send({...other,code}).expect(201);
      const b=(await request(app).post("/api/auth/login").send(other)).body.token;
      const call=(method,path,session=token)=>request(app)[method]("/api/"+path).auth(session,{type:"bearer"});
      const chat=await AIChat.create({owner:user._id,title:"private",messages:[{role:"user",content:"test"}]});
      for(const method of ["get","delete"])await call(method,"tutor/chats/"+chat.id,b).expect(404);
      await call("get","admin/report",b).expect(403);
      const starts=Object.fromEntries(subjectsFor(student.stream).map(s=>[s.id,s.lessons[0].id]));
      await call("put","learning").send({starts,budgets:Array(7).fill(90),hour:"15:00"}).expect(200);
      await call("put","lesson-books/1-1/progress").send({page:5}).expect(200);
      for(let i=0;i<2;i++)await call("post","learning/finish").send({code:"1-1"}).expect(200);
      const q=quizzes[0];
      const answers=Object.fromEntries(q.questions.map(x=>[x.id,x.answer]));
      for(let i=0;i<2;i++)await call("post","progress/quiz-results").send({quizId:q.id,answers,attemptKey:"repeat"}).expect(201);
      const empty=(await call("get","learning?owner="+user.id,b).expect(200)).body;
      assert.deepEqual([empty.plan,empty.chats,empty.total,empty.done],[null,0,0,[]]);
      const a=(await call("get","learning").expect(200)).body;
      assert.deepEqual([a.plan.starts,a.chats,a.done,a.correct,a.total,a.quizzes.length],[starts,1,["math-u1-l1"],q.questions.length,q.questions.length,1]);
      await call("patch","auth/me",b).send({fullName:"اسم جديد",role:"admin"}).expect(200);
      await call("patch","auth/me",b).send({fullName:"اسم آخر"}).expect(409);
      await call("patch","auth/me",b).send({current:student.password,password:"StrongNew123"}).expect(200);
      await call("get","auth/me",b).expect(401);
    });
    await t.test('inactive accounts cannot sign in or use existing tokens', async () => {
      await User.updateOne({ _id: user._id }, { $set: { status: 'INACTIVE' } });
      assert.equal((await request(app).post('/api/auth/login').send(student)).status, 403);
      assert.equal((await request(app).get('/api/auth/me').auth(token, { type: 'bearer' })).status, 401);
    });
  } finally {
    if (User.db.readyState === 1) await clearTestCollections();
    await disconnectTestDatabase();
    if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret;
  }
});
