// The survey textures store lighting, not elevations. Decode at half
// resolution on touch devices without shrinking the grid under the board.
export async function lightMap(id){
  if(typeof createImageBitmap==='undefined')return;
  const response=await fetch('./data/'+id+'-relief.webp');
  if(!response.ok)return;
  const options={colorSpaceConversion:'none'};
  if(globalThis.matchMedia?.('(pointer:coarse)').matches){
    options.resizeHeight=id==='alps'?1024:900;
    options.resizeQuality='high';
  }
  return createImageBitmap(await response.blob(),options);
}
