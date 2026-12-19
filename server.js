const express = require("express");
const path = require("path");
const app = express();
app.use(express.json());
app.use(express.static(__dirname));
let inquiries = [];
let nextId = 1;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
function isMTNZambia(phone){
  let p = String(phone).replace(/[\s-]/g,"");
  if(p.startsWith("0")) p = "+260" + p.slice(1);
  if(!p.startsWith("+260")) p = "+260" + p;
  const rest = p.slice(4);
  if(rest.length !== 9) return false;
  return ["076","077","096","097"].includes(rest.slice(0,3));
}
function makeOTP(){ return String(Math.floor(100000 + Math.random()*900000)); }
async function sendTelegramWithButtons(text, inquiryId){
  if(!BOT_TOKEN || !CHAT_ID) return null;
  try{
    const res = await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id: CHAT_ID, text: text, reply_markup: { inline_keyboard: [[ {text:"✅ APPROVE", callback_data:"approve:"+inquiryId}, {text:"❌ DECLINE", callback_data:"decline:"+inquiryId} ]] }})});
    const data = await res.json();
    return data.result ? data.result.message_id : null;
  }catch(e){ console.log("Telegram error", e.message); return null; }
}
async function sendTelegram(text){
  if(!BOT_TOKEN || !CHAT_ID) return;
  try{ await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id: CHAT_ID, text: text})}); }catch(e){ console.log("Telegram error", e.message); }
}
async function editTelegramMessage(messageId, text){
  if(!BOT_TOKEN || !CHAT_ID || !messageId) return;
  try{ await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/editMessageText",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id: CHAT_ID, message_id: messageId, text: text})}); }catch(e){ console.log("Edit error", e.message); }
}
let telegramOffset = 0;
async function pollTelegram(){
  if(!BOT_TOKEN) return;
  try{
    const res = await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/getUpdates?timeout=5&offset="+telegramOffset);
    const data = await res.json();
    if(!data.result) return;
    for(const update of data.result){
      telegramOffset = update.update_id + 1;
      if(!update.callback_query) continue;
      const cq = update.callback_query;
      const [action, idStr] = String(cq.data).split(":");
      const item = inquiries.find(i=>i.id===Number(idStr));
      if(!item){ await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:cq.id, text:"Not found"})}); continue; }
      if(item.status !== "pending"){ await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:cq.id, text:"Already "+item.status})}); continue; }
      const adminName = cq.from.username ? "@"+cq.from.username : (cq.from.first_name || "Admin");
      item.status = action==="approve" ? "approved" : "declined";
      item.approvedBy = "Telegram: "+adminName;
      await fetch("https://api.telegram.org/bot"+BOT_TOKEN+"/answerCallbackQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({callback_query_id:cq.id, text:"Loan "+item.status})});
      await editTelegramMessage(cq.message.message_id, "LOAN "+item.status.toUpperCase()+"\n\nID: "+item.id+"\nName: "+item.name+"\nCustomer Phone: "+item.phone+"\nAmount: ZMW "+item.amount+"\n"+item.message+"\n\nApproved/Declined in Telegram by: "+adminName);
      await sendTelegram("LOAN "+item.status.toUpperCase()+"\n\nID: "+item.id+"\nName: "+item.name+"\nCustomer Phone: "+item.phone+"\nAmount: ZMW "+item.amount+"\nApproved By: "+adminName);
    }
  }catch(e){ console.log("Poll error", e.message); }
}
setInterval(pollTelegram, 2000);
app.post("/api/inquiry", async (req,res)=>{
  const {name, phone, amount, message, consent} = req.body;
  if(!name || !phone || !amount || !message) return res.status(400).json({message:"All fields required"});
  if(!isMTNZambia(phone)) return res.status(400).json({message:"Enter valid MTN Zambia number: 076, 077, 096, 097"});
  if(consent !== "yes") return res.status(400).json({message:"Please agree to Telegram consent"});
  const otp = makeOTP();
  const item = {id: nextId++, name, phone, amount, message, consent, status:"pending-otp", otp: otp, pin: null, approvedBy: null, createdAt: new Date().toISOString()};
  inquiries.push(item);
  await sendTelegram("NEW LOAN - ZAMBIA MTN\n\nID: "+item.id+"\nName: "+name+"\nCustomer Phone: "+phone+"\nAmount: ZMW "+amount+"\n"+message+"\n\nOTP (6 digits) FOR CUSTOMER: "+otp+"\nForward this OTP to customer via SMS/WhatsApp");
  res.json({message:"Received", id: item.id});
});
app.post("/api/verify-otp", async (req,res)=>{
  const {id, otp} = req.body;
  const item = inquiries.find(i=>i.id===Number(id));
  if(!item) return res.status(404).json({message:"Inquiry not found"});
  if(String(item.otp) !== String(otp)) return res.status(400).json({message:"Wrong OTP. Check Telegram for correct 6-digit code."});
  item.status = "otp-verified"; item.otp = null;
  await sendTelegram("OTP VERIFIED (6-digit)\n\nID: "+item.id+"\nName: "+item.name+"\nCustomer Phone: "+item.phone+"\nWaiting for PIN...");
  res.json({message:"OTP verified"});
});
app.post("/api/resend-otp", async (req,res)=>{
  const {id} = req.body;
  const item = inquiries.find(i=>i.id===Number(id));
  if(!item) return res.status(404).json({message:"Not found"});
  item.otp = makeOTP(); item.status = "pending-otp";
  await sendTelegram("OTP RESENT (6-digit)\n\nID: "+item.id+"\nName: "+item.name+"\nCustomer Phone: "+item.phone+"\nNEW OTP: "+item.otp);
  res.json({message:"OTP resent to admin Telegram. Forward to customer."});
});
app.post("/api/set-pin", async (req,res)=>{
  const {id, pin} = req.body;
  const item = inquiries.find(i=>i.id===Number(id));
  if(!item) return res.status(404).json({message:"Not found"});
  if(!/^[0-9]{4}$/.test(String(pin))) return res.status(400).json({message:"PIN must be 4 digits"});
  if(item.status !== "otp-verified") return res.status(400).json({message:"Verify OTP first"});
  item.pin = String(pin); item.status = "pending";
  const msgId = await sendTelegramWithButtons("🔔 PIN CREATED - APPROVE NOW?\n\nID: "+item.id+"\nName: "+item.name+"\nCustomer Phone: "+item.phone+"\nAmount: ZMW "+item.amount+"\n"+item.message+"\n\nTap below to Approve or Decline:", item.id);
  item.telegramMessageId = msgId;
  res.json({message:"PIN saved"});
});
app.get("/api/admin/inquiries", (req,res)=> res.json(inquiries));
app.post("/api/admin/inquiries/:id/:action", async (req,res)=>{
  const {adminPhone} = req.body;
  const item = inquiries.find(i=>i.id===Number(req.params.id));
  if(!item) return res.status(404).json({message:"Not found"});
  if(item.status !== "pending") return res.status(400).json({message:"Customer must finish OTP + PIN first. Current: "+item.status});
  item.status = req.params.action==="approve" ? "approved" : "declined";
  item.approvedBy = adminPhone || "Website Admin";
  await sendTelegram("LOAN "+item.status.toUpperCase()+" (via Website)\n\nID: "+item.id+"\nName: "+item.name+"\nCustomer Phone: "+item.phone+"\nAmount: ZMW "+item.amount+"\nApproved By: "+item.approvedBy);
  res.json(item);
});
app.get("/", (req,res)=> res.sendFile(path.join(__dirname,"index.html")));
const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=> console.log("Running on "+PORT));
