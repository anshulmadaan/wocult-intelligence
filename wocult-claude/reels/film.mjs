import {createRequire} from "module";import {spawn} from "child_process";import {existsSync} from "fs";const require=createRequire(import.meta.url);
const {chromium}=(await import("playwright-core"));
const own=["/usr/bin/google-chrome","/usr/bin/chromium"].find(existsSync);
const b=await chromium.launch({...(own?{executablePath:own}:{}),args:["--allow-file-access-from-files"]}),p=await b.newPage({viewport:{width:1080,height:1920}});
p.on("pageerror",e=>console.log("ERR",e.message));await p.goto("file://" + process.cwd() + "/reel.html");await p.evaluate(()=>window.ready.then(()=>1));
const D=await p.evaluate(()=>DUR);console.log("dur",D);
if(process.argv[2]==="stills"){for(const t of process.argv[3].split(",")){await p.evaluate(t=>render(t),+t);await p.screenshot({path:`st_${t}.jpg`,type:"jpeg",quality:92})}await b.close();process.exit()}
const n=Math.round(D*30),ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-c:v","mjpeg","-framerate","30","-i","-","-c:v","libx264","-crf","18","-preset","veryfast","-pix_fmt","yuv420p","tmp.mp4"],{stdio:["pipe","inherit","inherit"]});
for(let i=0;i<n;i++){await p.evaluate(t=>render(t),i/30);const s=await p.screenshot({type:"jpeg",quality:92});if(!ff.stdin.write(s))await new Promise(r=>ff.stdin.once("drain",r))}
ff.stdin.end();const c=await new Promise(r=>ff.on("close",r));console.log("frames",n,"exit",c);await b.close();
