import { pipeline, env, TextStreamer, InterruptableStoppingCriteria } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
env.allowLocalModels=false;
env.backends.onnx.wasm.numThreads=1;
const models={small:"HuggingFaceTB/SmolLM2-135M-Instruct",llama:"onnx-community/Llama-3.2-1B-Instruct-ONNX"};
let generator, loadedVariant, active;
self.onmessage=async({data})=>{
 const {id,messages,cancel,variant="small"}=data;
 if(cancel){if(active?.id===id){active.cancelled=true;active.stop.interrupt();}return;}
 if(active){self.postMessage({id,error:"The model is finishing its previous turn."});return;}
 const state={id,cancelled:false,stop:new InterruptableStoppingCriteria()};active=state;
 try{
  if(loadedVariant!==variant||!generator){
   await generator?.dispose();
   generator=undefined;loadedVariant=undefined;
   generator=await pipeline("text-generation",models[variant],{device:"wasm",dtype:variant==="llama"?"q4":"q8",...(variant==="llama"?{use_external_data_format:true}:{}),progress_callback:progress=>{
    if(progress.status==="progress"&&progress.file?.includes(".onnx"))self.postMessage({id,progress:Math.round(progress.progress)});
   }});
   loadedVariant=variant;
  }
  if(!messages){self.postMessage({id,result:true});return;}
  const manager=messages[0].content.startsWith("You are the World Manager");
  const streamer=manager?undefined:new TextStreamer(generator.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:token=>{if(!state.cancelled)self.postMessage({id,token});}});
  const result=await generator(messages,{max_new_tokens:manager?104:variant==="llama"?92:48,do_sample:false,repetition_penalty:1.12,return_full_text:false,streamer,stopping_criteria:[state.stop]});
  if(state.cancelled){self.postMessage({id,cancelled:true});return;}
  const generated=result[0]?.generated_text, answer=Array.isArray(generated)?generated.at(-1)?.content:generated;
  if(typeof answer!=="string"||!answer.trim())throw Error("The model returned an empty answer.");
  self.postMessage({id,result:answer.trim()});
 }catch(error){self.postMessage({id,error:error.message||"Model request failed"});}
 finally{if(active===state)active=null;}
};
