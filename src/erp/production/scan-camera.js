/* Сканирование камерой телефона: окно с видео задней камеры, рамкой и фонариком;
   считанный код уходит тем же путём, что ввод сканера. Владелец 30.11.2026:
   «а как на мобильной версии хоть что-то сканировать?» — кнопка 📷 у поля скана
   станции (телефон, где есть камера). Только там: «камера только при сканировании
   баркодов» — в поиске над таблицами её нет. Читает подряд: считал — результат
   сразу, камера ждёт следующий (opt.keep); без keep — один код и окно закрывается.
   Тот же код подряд не повторяется 2 секунды.
   Видео не уходит с телефона и не записывается: кадр живёт в памяти до разбора.
   Распознаёт Android-браузер сам (BarcodeDetector), где его нет (iPhone) —
   scanDecodeImage (erp/production/scan-decode).
   IN : navigator.mediaDevices.getUserMedia; scanDecodeImage, scanCleanText
   OUT: scanCamCan() — есть ли камера; scanCamOpen(onCode, opt) — окно камеры;
        scanCamNote(text, bad) — что вышло со сканом (станция: «→ POLISH»);
        scanCamClose() */

let scanCam=null;
const SCAN_CAM_REPEAT_MS=2000,SCAN_CAM_EVERY_MS=120,SCAN_CAM_MAX_W=1280;
function scanCamCan(){
 return typeof mobilePhone==='function'&&mobilePhone()&&!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
}
function scanCamEl(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
/* opt: title — надпись сверху, keep — читать подряд (станция), onType — «ввести руками». */
function scanCamOpen(onCode,opt){
 scanCamClose();
 const o=opt||{},box=scanCamEl('div','scan-cam'),video=scanCamEl('video','scan-cam-video');
 box.setAttribute('role','dialog');box.setAttribute('aria-label','Camera scan');
 video.setAttribute('playsinline','');video.muted=true;video.autoplay=true;
 const head=scanCamEl('div','scan-cam-head'),close=scanCamEl('button','scan-cam-close','✕');
 close.type='button';close.setAttribute('aria-label','Close camera');
 head.append(scanCamEl('b','scan-cam-title',o.title||'Point at the sticker'),close);
 const frame=scanCamEl('div','scan-cam-frame'),hint=scanCamEl('div','scan-cam-hint','Barcode or QR'),
  read=scanCamEl('div','scan-cam-read'),foot=scanCamEl('div','scan-cam-foot'),
  torch=scanCamEl('button','scan-cam-torch','Light'),type=scanCamEl('button','scan-cam-type','Type number');
 torch.type=type.type='button';torch.hidden=true;
 foot.append(torch,type);box.append(video,frame,head,hint,read,foot);document.body.appendChild(box);
 const canvas=scanCamEl('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 scanCam={box,video,stream:null,timer:0,last:'',lastAt:0,busy:false,detector:null,torchOn:false,show:null};
 const cam=scanCam;
 close.onclick=()=>scanCamClose();
 type.onclick=()=>{scanCamClose();if(o.onType)o.onType();};
 const show=(text,cls)=>{read.textContent=text;read.className='scan-cam-read show'+(cls?' '+cls:'');};
 cam.show=show;
 const got=text=>{
  const t=scanCleanText(text),now=Date.now();if(!t)return;
  if(t===cam.last&&now-cam.lastAt<SCAN_CAM_REPEAT_MS)return;
  cam.last=t;cam.lastAt=now;
  try{if(navigator.vibrate)navigator.vibrate(60);}catch(e){}
  show(t);
  if(!o.keep)scanCamClose();
  onCode(t);
 };
 const tick=async()=>{
  if(scanCam!==cam)return;
  if(!cam.busy&&video.readyState>=2&&video.videoWidth){
   cam.busy=true;
   try{
    if(cam.detector){const r=await cam.detector.detect(video);if(r&&r[0])got(r[0].rawValue);}
    else{
     const k=Math.min(1,SCAN_CAM_MAX_W/video.videoWidth),w=Math.round(video.videoWidth*k),h=Math.round(video.videoHeight*k);
     if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
     ctx.drawImage(video,0,0,w,h);
     const t=scanDecodeImage(ctx.getImageData(0,0,w,h));if(t)got(t);
    }
   }catch(e){}
   cam.busy=false;
  }
  if(scanCam===cam)cam.timer=setTimeout(tick,SCAN_CAM_EVERY_MS);
 };
 (async()=>{
  try{
   if('BarcodeDetector' in window){
    const have=await window.BarcodeDetector.getSupportedFormats();
    const want=['qr_code','code_128'].filter(f=>have.includes(f));
    if(want.length===2)cam.detector=new window.BarcodeDetector({formats:want});
   }
  }catch(e){cam.detector=null;}
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
   if(scanCam!==cam){stream.getTracks().forEach(t=>t.stop());return;}
   cam.stream=stream;video.srcObject=stream;
   try{await video.play();}catch(e){}
   const track=stream.getVideoTracks()[0],caps=track&&track.getCapabilities?track.getCapabilities():{};
   if(caps&&caps.torch){torch.hidden=false;torch.onclick=async()=>{cam.torchOn=!cam.torchOn;try{await track.applyConstraints({advanced:[{torch:cam.torchOn}]});}catch(e){}torch.classList.toggle('on',cam.torchOn);};}
   tick();
  }catch(e){
   show(e&&e.name==='NotAllowedError'?'Camera blocked · allow it in Settings':'Camera not available','bad');
  }
 })();
}
function scanCamNote(text,bad){if(scanCam&&scanCam.show)scanCam.show(text,bad?'bad':'');}
function scanCamClose(){
 const cam=scanCam;if(!cam)return;scanCam=null;
 clearTimeout(cam.timer);
 if(cam.stream)cam.stream.getTracks().forEach(t=>t.stop());
 cam.box.remove();
}
