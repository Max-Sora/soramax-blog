'use strict'
// Preserve the original portable edition's local workshop links.
if(location.hash.startsWith('#plan=')) location.replace('/games/last-light/single/'+location.hash)
document.getElementById('help').onclick=()=>document.getElementById('guide').showModal()
const scene=document.getElementById('scene')
Art.scene(scene,[true,true,false,true],0)
document.querySelectorAll('nav canvas').forEach((canvas,i)=>Art.icon(canvas,[3,1,2][i]))
