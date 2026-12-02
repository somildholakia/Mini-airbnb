"use strict";
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const { createAsyncCache } = require("../utils/async-cache");
const path = require("node:path");
const http = require("node:http");

async function main() {
  let calls=0,time=0;
  const cache=createAsyncCache(async()=>++calls,{ttl:5,now:()=>time});
  assert.deepEqual(await Promise.all([cache.get(),cache.get()]),[1,1]);
  assert.equal(await cache.get(),1);
  time=6;
  assert.equal(await cache.get(),2);
  cache.invalidate();
  assert.equal(await cache.get(),3);
  let count=0;
  const transient=createAsyncCache(async()=>{if(!count++)throw new Error("temporary");return "ready";});
  await assert.rejects(transient.get(),/temporary/);
  assert.equal(await transient.get(),"ready");

  const app=spawn(process.execPath,[path.join(__dirname,"../app.js")],{
    env:{...process.env,PORT:"4326",NODE_ENV:"production",ATLASTDB_URL:"",SECRET:""}
  });
  const exited=once(app,"exit");
  app.stderr.resume();
  try {
    await Promise.race([
      once(app.stdout,"data"),
      exited.then(([code])=>{throw new Error("fixture exited before ready: "+code);}),
      new Promise((_resolve,reject)=>setTimeout(()=>reject(new Error("fixture start timed out")),5000).unref())
    ]);
    const url="http://127.0.0.1:4326";
    const active=await fetch(url+"/health");
    assert.equal(active.status,200);
    assert.equal(active.headers.get("cache-control"),"no-store");
    const warming=await fetch(url+"/ready");
    assert.equal(warming.status,503);
    assert.equal(warming.headers.get("cache-control"),"no-store");
    const guarded=await fetch(url+"/listings");
    assert.equal(guarded.status,503);
    assert.equal(guarded.headers.get("retry-after"),"5");
    assert.equal(await guarded.json().then(r=>r.status),"starting");
    const staticFile=await fetch(url+"/images/stay-image-fallback.svg");
    assert.equal(staticFile.status,200);
    assert.match(staticFile.headers.get("cache-control"),/max-age=300/);
    const etag=staticFile.headers.get("etag");
    assert.ok(etag);
    await staticFile.text();
    const cached=await new Promise((resolve,reject)=>http.get(url+"/images/stay-image-fallback.svg",{headers:{"If-None-Match":etag}},response=>{response.resume();resolve(response.statusCode);}).on("error",reject));
    assert.equal(cached,304);
  } finally {
    if(app.exitCode===null)app.kill("SIGTERM");
    await exited;
  }
  console.log("Validated country-cache concurrency/expiry/recovery, health and readiness separation, warming Retry-After, and static 304 revalidation.");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
