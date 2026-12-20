export async function caseText(file){
 if(file.size>8*1024*1024)throw Error("Choose a file under 8 MB.");
 const ext=file.name.split(".").pop().toLowerCase();
 let text="";
 if(["txt","md"].includes(ext))text=await file.text();
 else if(ext==="pdf"){
  const pdf=await import("./case-reader/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc=new URL("./case-reader/pdf.worker.min.mjs",import.meta.url).href;
  const doc=await pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true}).promise;
  try{
   for(let n=1;n<=Math.min(60,doc.numPages)&&text.length<80000;n++){
    const page=await doc.getPage(n);
    text+=(await page.getTextContent()).items.map(i=>i.str+(i.hasEOL?"\n":" ")).join("")+"\n";
   }
   if(doc.numPages>60)text+="\n[Only the first 60 pages were read.]";
  }finally{await doc.destroy()}
 }else if(ext==="docx"){
  const {unzipSync,strFromU8}=await import("./case-reader/browser.js");
  const part="word/document.xml";
  let found=false;
  const xml=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
   if(entry.name!==part||found||entry.originalSize>6000000)return false;
   found=true;return true;
  }})[part];
  if(!xml)throw Error("Cannot read this document. Paste a shorter extract.");
  const doc=new DOMParser().parseFromString(strFromU8(xml),"application/xml");
  text=Array.from(doc.getElementsByTagNameNS("*","p"),p=>Array.from(p.getElementsByTagNameNS("*","t"),t=>t.textContent).join("")).join("\n");
 }else throw Error("Use a text PDF, DOCX, TXT or Markdown file.");
 if(!text.trim())throw Error("No text found. For a scan, run OCR first or paste the facts.");
 return text.trim();
}
