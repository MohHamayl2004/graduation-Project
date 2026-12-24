import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("progress separates quiz attempts, chat and completion", async () => {
  const server = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: "custom", logLevel: "error" });
  try {
    const { AuthProvider } = await server.ssrLoadModule("/src/context/AuthContext.jsx");
    const { Report }=await server.ssrLoadModule("/src/pages/Progress/index.jsx");
    const render=props=>renderToStaticMarkup(React.createElement(StaticRouter,null,React.createElement(AuthProvider,null,React.createElement(Report,{user:{stream:"scientific"},data:{plan:null,done:[],reviews:[],quizzes:[],correct:0,total:0,chats:0,ungraded:0,...props}}))));
    assert.match(render({}),/جهّز خطتك/);
    const loaded=render({correct:3,total:4,chats:2,done:["math-u1-l1"],quizzes:[{_id:"a",studyLessonId:"math-u1-l1",correct:3,total:4,createdAt:"2026-12-01"}]});
    for(const value of [/75٪/,/2 محادثات/,/أنهيت 1/,/متوسط التغير/,/3 من 4/])assert.match(loaded,value);
  } finally { await server.close(); }
});
