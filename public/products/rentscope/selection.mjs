import {parse} from './workflow.mjs';
/** IDs belong to the active configuration, never to a previous import's namespace. */
export function rebuildSelection(previousText,config){
  let previous;
  try{previous=parse(previousText);}catch{/* Malformed draft preferences must not prevent a verified replay import. */}
  const preferences=previous?.preferences??{maxMonthlyUsd:1600,minBedrooms:0,cities:[],furnished:'any'};
  return {preferences:structuredClone(preferences),candidateIds:config.items.map(item=>item.listingId)};
}
