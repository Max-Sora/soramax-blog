import {previewTransfer,serializeTransfer} from './vendor/transfer.mjs';
export function mergeSnapshot(incomingText,baselineText=''){
 const preview=previewTransfer(incomingText,baselineText);
 if(!preview.ok)throw Error('快照拒绝：'+[...new Set(preview.issues.map(e=>e.code))].join(','));
 return {listings:preview.listings,count:preview.total};
}
export function snapshotBackup(incomingText,baselineText='',format='backup'){
 const result=mergeSnapshot(incomingText,baselineText);
 return serializeTransfer(result.listings,{format});
}
export function restoreSnapshot(text){mergeSnapshot(text);return text;}
