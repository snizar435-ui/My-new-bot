let selectedLang = "en";
let currentInquiryId = null;
const T = {
en:{months:" Months",langName:"English",otpTitle:"Enter OTP",otpSub:"We sent a 6-digit code to your MTN number.",pinTitle:"Create PIN",alertPurpose:"Please enter loan purpose",alertName:"Enter first and last name",alertPhone:"Enter valid MTN number e.g. 977123456",alertOtp:"Enter 6-digit OTP",alertPin:"PIN must be 4 digits",alertPinMatch:"PINs do not match"},
bem:{months:" Imyeshi",langName:"Bemba",otpTitle:"Lembani OTP",otpSub:"Twatumina kodi wa manamba 6 ku namba yenu ya MTN.",pinTitle:"Pangani PIN",alertPurpose:"Lembeni mulandu wa nkalama",alertName:"Lembeni ishina lyenu lyonse",alertPhone:"Lembeni namba ya MTN iyashininkulu nga 977123456",alertOtp:"Lembeni OTP wa manamba 6",alertPin:"PIN afwile ukuba manamba 4",alertPinMatch:"PIN taishile ukulingana"},
nya:{months:" Miyezi",langName:"Nyanja",otpTitle:"Lembani OTP",otpSub:"Tatumiza kodi ya manambala 6 ku nambala yanu ya MTN.",pinTitle:"Pangani PIN",alertPurpose:"Lembani cholinga cha ngongole",alertName:"Lembani dzina lanu lonse",alertPhone:"Lembani nambala yolondola ya MTN monga 977123456",alertOtp:"Lembani OTP ya manambala 6",alertPin:"PIN iyenera kukhala manambala 4",alertPinMatch:"PIN sakugwirizana"}
};
function showPage(id){ document.querySelectorAll(".page").forEach(p=>p.style.display="none"); document.getElementById(id).style.display="block"; window.scrollTo(0,0); }
function selectLang(lang){ selectedLang=lang; document.getElementById("t-otp-title").textContent=T[lang].otpTitle; document.getElementById("t-otp-sub").textContent=T[lang].otpSub; document.getElementById("t-pin-title").textContent=T[lang].pinTitle; updateSim(); showPage("page2"); }
const simAmount=document.getElementById("simAmount");
const simPeriod=document.getElementById("simPeriod");
function updateSim(){
  const amt=Number(simAmount.value), per=Number(simPeriod.value);
  document.getElementById("simAmountText").textContent="ZMW "+amt.toLocaleString();
  document.getElementById("simPeriodText").textContent=per+T[selectedLang].months;
  const total=amt+(amt*10/100);
  document.getElementById("monthlyText").textContent="ZMW "+(total/per).toFixed(2);
}
simAmount.addEventListener("input",updateSim);
simPeriod.addEventListener("input",updateSim);
updateSim();
function goPage3(){ if(!document.getElementById("loanPurpose").value){alert(T[selectedLang].alertPurpose);return;} showPage("page3"); }
function isMTNZambia(phone){
  let p=phone.replace(/[\s-]/g,"");
  if(p.startsWith("0")) p="+260"+p.slice(1);
  if(!p.startsWith("+260")) p="+260"+p;
  const rest=p.slice(4);
  if(rest.length!==9) return false;
  return ["076","077","096","097"].includes(rest.slice(0,3));
}
function normalizePhone(phone){
  let p=phone.trim().replace(/[\s-]/g,"");
  if(p.startsWith("0")) p="+260"+p.slice(1);
  if(!p.startsWith("+260")) p="+260"+p;
  return p;
}
function goPage4(){
  if(!document.getElementById("firstName").value||!document.getElementById("lastName").value){alert(T[selectedLang].alertName);return;}
  document.getElementById("sumLang").textContent=T[selectedLang].langName;
  document.getElementById("sumAmount").textContent="ZMW "+Number(simAmount.value).toLocaleString();
  document.getElementById("sumDuration").textContent=simPeriod.value+T[selectedLang].months;
  document.getElementById("sumName").textContent=document.getElementById("firstName").value+" "+document.getElementById("lastName").value;
  showPage("page4");
}
// PAGE 4 SUBMIT -> PAGE 5 OTP
document.getElementById("submitBtn").addEventListener("click", async()=>{
  const result=document.getElementById("inquiryResult");
  let phone=document.getElementById("phone").value;
  if(!isMTNZambia(phone)){alert(T[selectedLang].alertPhone);return;}
  phone=normalizePhone(phone);
  const data={ name: document.getElementById("firstName").value+" "+document.getElementById("lastName").value, phone: phone, amount: simAmount.value, message: "Language: "+T[selectedLang].langName+" | Type: "+document.getElementById("loanType").value+" | Duration: "+simPeriod.value+" months | Purpose: "+document.getElementById("loanPurpose").value+" | Network: MTN Zambia", consent: document.getElementById("consent").checked ? "yes" : "no" };
  try{
    result.textContent="Sending...";
    const res=await fetch("/api/inquiry",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const ans=await res.json();
    if(!res.ok) throw new Error(ans.message);
    currentInquiryId = ans.id;
    showPage("page5");
  }catch(e){ result.textContent="ERROR: "+e.message+" - Are you on Render link? Not GitHub Pages?"; }
});
// PAGE 5 OTP -> PAGE 6 PIN
async function verifyOTP(){
  const otp = document.getElementById("otpInput").value.trim();
  const out = document.getElementById("otpResult");
  if(otp.length!==6){ out.textContent=T[selectedLang].alertOtp; return; }
  const res = await fetch("/api/verify-otp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id: currentInquiryId, otp: otp})});
  const ans = await res.json();
  if(!res.ok){ out.textContent = ans.message; return; }
  showPage("page6");
}
async function resendOTP(){
  const res = await fetch("/api/resend-otp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id: currentInquiryId})});
  const ans = await res.json();
  document.getElementById("otpResult").textContent = ans.message || "OTP resent";
}
// PAGE 6 PIN -> SUCCESS
async function savePIN(){
  const pin = document.getElementById("pinInput").value.trim();
  const confirm = document.getElementById("pinConfirm").value.trim();
  const out = document.getElementById("pinResult");
  if(pin.length!==4 || !/^[0-9]{4}$/.test(pin)){ out.textContent=T[selectedLang].alertPin; return; }
  if(pin!==confirm){ out.textContent=T[selectedLang].alertPinMatch; return; }
  const res = await fetch("/api/set-pin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id: currentInquiryId, pin: pin})});
  const ans = await res.json();
  if(!res.ok){ out.textContent = ans.message; return; }
  showPage("successPage");
}
document.getElementById("loadInquiries").addEventListener("click", async()=>{
  const adminPhoneRaw = document.getElementById("adminPhone").value;
  if(!isMTNZambia(adminPhoneRaw)){ alert("Admin: Enter valid MTN number first"); return; }
  const res=await fetch("/api/admin/inquiries");
  const list=await res.json();
  const box=document.getElementById("adminList");
  box.innerHTML=list.length===0?"<p>No inquiries yet.</p>":"";
  list.forEach(item=>{
    const d=document.createElement("div"); d.className="admin-card";
    d.innerHTML="<b>#"+item.id+" - "+item.name+"</b><br>Customer Phone: "+item.phone+"<br>Amount: ZMW "+item.amount+"<br>"+item.message+"<br><b>Status: "+item.status+"</b><br>Approved By: "+(item.approvedBy||"—")+"<br><br><button class='big-btn' onclick=\"decide("+item.id+",'approve')\">Approve</button><button class='grey-btn' onclick=\"decide("+item.id+",'decline')\">Decline</button>";
    box.appendChild(d);
  });
});
async function decide(id,action){
  const adminPhoneRaw = document.getElementById("adminPhone").value;
  if(!isMTNZambia(adminPhoneRaw)){ alert("Admin: Enter valid MTN number first"); return; }
  const adminPhone = normalizePhone(adminPhoneRaw);
  await fetch("/api/admin/inquiries/"+id+"/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({adminPhone: adminPhone})});
  document.getElementById("loadInquiries").click();
}
