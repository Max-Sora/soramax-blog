/** One identity map for a workflow packet. Comparison position is never identity. */
export function candidateAliases(listings){
 const retained=listings.every(l=>typeof l.id==='string'&&/^C[1-9]\d{0,3}$/u.test(l.id)&&(l.tags?.includes('FINANCIAL_REPLAY')||l.source==='Finance replay (unverified)'));
 return new Map(listings.map((l,i)=>[l.id,retained?l.id:`C${i+1}`]));
}
