// Figma Plugin API. Provide a fresh instance or a new master. Does not create nodes.
// crop = [x, y, width, height] in fractions of the entire source image.
function applyCoverArt(cover, hash, crop, colors) {
  if (!cover || !["COMPONENT","INSTANCE"].includes(cover.type)) throw Error("Expected cover component or instance")
  const layers = cover.children.filter(c => c.name === "主视觉" && c.type === "RECTANGLE")
  if (layers.length !== 1 || !hash || !figma.getImageByHash(hash)) throw Error("Check artwork layer / image hash")
  if (colors.length !== 3 || colors.some(s => !/^[0-9a-f]{6}$/i.test(s))) throw Error("Expected three six-digit hex colors")
  if (crop.length !== 4 || !crop.every(Number.isFinite)) throw Error("Invalid crop")
  const [x,y,w,h] = crop
  if(x<0 || y<0 || w<=0 || h<=0 || x+w>1.00001 || y+h>1.00001) throw Error("Crop exceeds source")
  const rgb = hex => ({r:parseInt(hex.slice(0,2),16)/255,g:parseInt(hex.slice(2,4),16)/255,b:parseInt(hex.slice(4),16)/255})
  const [dark,mid,bright]=colors
  const ramp=(points,mode="NORMAL",transform=[[1,0,0],[0,1,0]])=>({
    type:"GRADIENT_LINEAR",blendMode:mode,gradientTransform:transform,
    gradientStops:points.map(([position,hex,a])=>({position,color:{...rgb(hex),a}}))
  })
  const art=layers[0]
  const hero=cover.width/cover.height>2
  const seam = art.x / cover.width
  const mix=(a,b,t)=>[0,2,4].map(j=>Math.round(parseInt(a.slice(j,j+2),16)*(1-t)+parseInt(b.slice(j,j+2),16)*t).toString(16).padStart(2,"0")).join("")
  const base=mix(dark,mid,0.42)
  const end=mix(dark,bright,0.55)
  cover.fills=[ramp([[0,dark,1],[seam,base,1],[1,end,1]])]
  art.fills=[
    ramp([[0,base,1],[0.23,mix(base,mid,0.12),1],[0.63,mix(dark,"14131D",0.36),1],[1,end,1]]),
    {type:"IMAGE",imageHash:hash,scaleMode:"CROP",imageTransform:[[w,0,x],[0,h,y]]},
    ramp([[0,base,1],[0.23,mix(base,mid,0.12),1],[0.63,mix(dark,"14131D",0.36),1],[1,end,1]],"LIGHTEN"),
    ramp([[0,base,1],[0.08,base,0.83],[hero?0.20:0.24,base,0.09],[0.35,base,0]])
  ]
  return [cover.id,art.id]
}
