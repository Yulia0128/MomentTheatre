import {storageCalculation} from './storage-compute.js';
self.onmessage=({data})=>{
  try{self.postMessage({id:data.id,value:storageCalculation(data.kind,data.value,self)});}
  catch(error){self.postMessage({id:data.id,error:(error.message?.includes('512 MB') || data.kind==='tavern' && error.message?.endsWith('已停止上传。'))?error.message:'资料计算失败，原有效版本仍保留。'});}
};
