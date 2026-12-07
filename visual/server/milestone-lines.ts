export function milestoneLines(projection:number):number[]{
 const center=Math.max(5,Math.round(projection/5)*5);
 return [...new Set([-10,-5,0,5,10].map(offset=>Math.max(5,center+offset)))];
}
