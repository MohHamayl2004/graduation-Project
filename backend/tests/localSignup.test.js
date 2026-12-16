import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { createApp } from "../app.js";
import { localSignup } from "../config/localSignup.js";
import User from "../models/User.js";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";

function setup(t) {
  const env = {NODE_ENV:"development",NIPRAS_LOCAL_SIGNUP:"true",JWT_SECRET:randomBytes(32).toString("hex")};
  for (const [key,value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
  }
}

test("temporary signup only applies to local development requests", t=>{
  setup(t);
  const req={socket:{remoteAddress:"127.0.0.1"},hostname:"localhost",get:()=>"http://localhost:5173"};
  assert.equal(localSignup(req),true);
  assert.equal(localSignup({...req,get:()=>"https://example.org"}),false);
  assert.equal(localSignup({...req,socket:{remoteAddress:"192.0.2.1"}}),false);
  process.env.NODE_ENV="production";
  assert.equal(localSignup(req),false);
});

test("local student can register without a code, with no production login or verified identity", {skip:!process.env.MONGO_URI_TEST},async t=>{
  await connectTestDatabase();
  t.after(disconnectTestDatabase);
  setup(t);
  const api=request(createApp());
  const student={fullName:"طالب محلي",email:"local@example.invalid",password:"Nipras-Demo-1",birthDate:"2008-05-10",stream:"scientific",city:"رفح"};
  const {body}=await api.post("/api/auth/signup").send(student).expect(201);
  assert.ok(body.registered && body.local && body.token && body.currentWorkspace);
  assert.equal(body.user.passwordHash,undefined);
  assert.equal(body.user.localSignupEmail,undefined);
  const me=()=>api.get("/api/auth/me").auth(body.token,{type:"bearer"});
  await me().expect(200);
  await api.post("/api/auth/signup").send(student).expect(409);
  await api.post("/api/auth/login").send(student).expect(200);
  assert.equal(body.user.email,student.email);
  assert.ok(!body.user.verifiedAt);
  assert.equal(await User.exists({email:student.email}),null);
  process.env.NODE_ENV="production";
  await me().expect(401);
  await api.post("/api/auth/login").send(student).expect(401);
});
