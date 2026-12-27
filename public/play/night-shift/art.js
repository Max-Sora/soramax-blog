const Art=(()=>{
const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join("");
const box=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
function skyline(){
 return repeat(21,i=>{
  const x=i*31-10, y=74+(i*59%53);
  return box(x,y,29,165-y,"#242357")+box(x+3,y-5,11,5,"#242357")+box(x+9,y-13,2,10,"#242357")+box(x+9,y-14,2,2,"#fdb0b2")+
   repeat(5,r=>repeat(4,j=>box(x+3+j*6,y+5+r*7,3,3,["#514a94","#292e66","#a26cbb","#474080","#ffb090"][(i+r*3+j*j)%5])));
 });
}
function rack(x,y,n,built,hot){
 const lights=hot?"#ff9376":"#5af4d8";
 const slots=repeat(5,i=>box(6,i*14+9,60,11,"#0e1a35")+box(10,i*14+12,27,2,"#42497a")+box(10,i*14+16,23,1,"#303b63")+
   '<g class="led" style="animation-delay:-'+i*.3+'s">'+box(52,i*14+13,4,3,lights)+box(59,i*14+13,3,3,i%2?"#7985ee":"#fdd277")+'</g>');
 let surface=built?
 '<path d="M0 -94L32 -110H104L72 -94Z" fill="#8588d0"/><path d="M72 -94L104 -110V-16L72 0Z" fill="#222850"/><path d="M79 -88L97 -97V-28L79 -19Z" fill="#181e42"/>'+
 repeat(10,i=>'<path d="M83 '+(-84+i*6)+'l10 -5" stroke="#444c87" stroke-width="2"/>')+
 '<g transform="translate(0 -94)">'+box(0,0,72,94,"#444d82")+box(2,0,2,94,"#929ae9")+box(5,3,62,3,lights)+slots+box(6,81,60,8,"#1e2747")+box(11,83,11,3,lights)+
 '<text x="60" y="88" fill="#c7d3ff" font-family="monospace" font-size="8" text-anchor="end">R0'+n+'</text></g>'+
 repeat(5,i=>'<path d="M'+(25+i*8)+' -99l13 -7" stroke="#484f87" stroke-width="4"/>'):
 '<path d="M0 0L32 -16H104L72 0Z" fill="#33416e" stroke="#94ade9" stroke-width="1.8" stroke-dasharray="6 4"/>'+
 '<g transform="translate(51 -31)"><circle r="13" fill="#273362" stroke="#8da3dc"/><path d="M-6 0H6M0 -6V6" stroke="#b3c4fa" stroke-width="2"/></g>';
 return '<g transform="translate('+x+' '+y+')"><path d="M-5 4L32 -21H112L76 4Z" fill="#101632" stroke="#6873b5"/>'+surface+'</g>';
}
function hall(s){
 const hue=s.turn===4?"#a85072":"#664691";
 return '<svg viewBox="0 0 600 260" role="img" aria-label="夜景机房，已启用 '+s.racks+' 台服务器"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#121839"/><stop offset=".52" stop-color="'+hue+'"/><stop offset="1" stop-color="#e996aa"/></linearGradient><linearGradient id="deck" x2="0" y2="1"><stop stop-color="#414b89"/><stop offset="1" stop-color="#222c58"/></linearGradient></defs>'+
 box(0,0,600,260,"url(#sky)")+
 repeat(52,i=>box((i*i*47+13*i)%598,8+(i*31)%88,i%4?1:2,2,"#b4b5ee"))+
 '<circle cx="444" cy="72" r="47" fill="#ed95b9" opacity=".14"/><circle cx="444" cy="72" r="34" fill="#ffccac"/>'+
 box(400,81,82,3,hue)+box(400,90,82,4,hue)+box(400,98,82,4,hue)+skyline()+
 repeat(5,i=>box(i*150-4,0,8,154,"#161d40")+box(i*150+4,0,2,154,"#515183"))+
 box(0,141,600,10,"#121c38")+box(0,144,600,2,"#7674bb")+
 box(0,151,600,109,"url(#deck)")+
 repeat(14,i=>'<path d="M'+(i*66)+' 151l-218 109" stroke="#5e639b" opacity=".55"/>')+
 repeat(5,i=>box(0,151+i*23,600,1,"#5a6197"))+
 '<path fill="none" stroke="#151937" stroke-width="8" d="M171 191H90l-60 30H0 M320 190l-83 41H98L38 261 M480 191l-82 41H286l-58 29"/>'+
 '<path fill="none" stroke="#58d6da" stroke-width="2" d="M171 191H90l-60 30H0 M320 190l-83 41H98L38 261 M480 191l-82 41H286l-58 29"/>'+
 repeat(3,i=>rack(115+i*145,195,i+1,i<s.racks,s.heat>=74||s.turn===4))+
 '<g transform="translate(65 180)">'+box(-7,39,42,5,"#171e42")+box(2,11,26,30,"#101630")+box(4,17,22,15,"#ffb554")+box(3,1,23,17,"#ffcc83")+box(0,5,28,12,"#ffb654")+box(10,8,20,10,"#152b4e")+box(16,10,10,3,"#78efed")+box(0,21,6,10,"#986e74")+box(8,34,3,6,"#566192")+box(20,34,3,6,"#566192")+box(12,38,5,4,"#272e51")+box(21,22,11,5,"#ffd885")+box(27,18,10,6,"#82bafc")+'</g>'+
 '<g transform="translate(535 182)">'+box(0,0,47,42,"#141e42")+box(3,3,41,34,"#59659f")+box(5,5,37,29,"#1b2851")+
 repeat(6,i=>box(8,8+4*i,31,2,s.cooling?"#5ae5df":"#454f87"))+box(30,38,10,2,"#80d7f9")+'</g>'+
 box(0,250,600,10,"#171d39")+repeat(25,i=>box(i*24,251,11,3,"#736997"))+'</svg>';
}
function icon(kind){
 const i=["thermal","baseline","heartbeat"].indexOf(kind), c=["#ffb18b","#b39aff","#69dcf1"][i];
 const glyph=[
  '<path d="M9 25h6V15h6V9h6v10h6v6h5v9h-6v5H15v-5H9Z" fill="'+c+'"/>'+box(18,26,12,10,"#ffda89")+box(22,22,4,12,"#ffdbab"),
  '<path d="M24 7 41 16 24 25 7 16Z" fill="'+c+'"/><path d="M7 19 22 27V42L7 33Z" fill="#7766cf"/><path d="M41 19 26 27V42L41 33Z" fill="#a384ef"/>',
  box(9,10,30,28,c)+box(13,14,22,5,"#256084")+box(13,22,22,5,"#256084")+box(13,30,22,5,"#256084")+repeat(3,i=>box(29,15+i*8,4,3,"#90ffeb"))
 ][i];
 return '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="10" fill="'+c+'" opacity=".14"/>'+glyph+'</svg>'
}
return {hall,icon};
})();
