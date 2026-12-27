(function(root){
  const csv=`id,bin,type,value,tol_pct,qty,bands,mark
R01,A-01,R,10kohm,1,2,棕黑黑红棕,1002
R02,A-02,R,22kΩ,1,2,红红黑红棕,2202
R03,A-03,R,47kΩ,5,1,黄紫橙金,473
R04,A-04,R,68kΩ,1,1,蓝灰黑红棕,6802
R05,A-05,R,200kΩ,0.5,2,红黑黑橙绿,2003
R06,A-06,R,1MΩ,1,2,棕黑黑黄棕,1004
R07,A-07,R,100kΩ,1,0,棕黑黄棕,104
C01,B-01,C,10pF,5,2,,100J
C02,B-02,C,40pF,5,2,,400J
C03,B-03,C,100pF,10,1,,101K
C04,B-04,C,4.7nF,10,2,,472K
C05,B-05,C,0.1uF,10,3,,104K
`;
  if(typeof module==='undefined')root.PartsDemo=csv;
  else module.exports=csv;
})(globalThis);
