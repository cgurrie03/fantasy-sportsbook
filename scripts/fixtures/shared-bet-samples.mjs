export const shareContext={fallbackParticipant:'Cooper Gurrie',url:'https://sportsbook.coopergurrie.com/t/SAMPLE-TICKET',teams:[{id:'a',name:'The 20 Year Rebuild'},{id:'b',name:'Kyle Monangai'}]};
const matchup='The 20 Year Rebuild vs. Kyle Monangai';
const pick=(family,label,odds=-110,extra={})=>({id:family,label,odds,detail:'',family,group:'a:b',matchupLabel:matchup,kind:'weekly',...extra});
const ticket=(picks,status='Open',extra={})=>{
 const combined=picks.reduce((value,pick)=>value*(pick.odds>0?1+pick.odds/100:1+100/-pick.odds),1);
 return {id:'sample',label:picks.length===1?'Single':picks.length+'-Leg Parlay',participant:'Cooper Gurrie',stake:10,odds:picks.length===1?picks[0].odds:combined>=2?Math.round((combined-1)*100):Math.round(-100/(combined-1)),status,created:'Sample',season:'2026',week:13,picks,...extra};
};
const one=(name,group,p)=>({name,group,ticket:ticket(p.family==='future_playoffs'?[p,{...p,id:p.id+'-second',label:'Diabloo · Make Playoffs',odds:-400}]:[p])});
export const sharedBetSamples=[
 one('Moneyline','Matchups',pick('moneyline','The 20 Year Rebuild',140)),
 one('Spread','Matchups',pick('spread','The 20 Year Rebuild +3.5')),
 one('Matchup Total — Over','Matchups',pick('match_total','Over 275.5')),
 one('Matchup Total — Under','Matchups',pick('match_total','Under 275.5')),
 one('Team Total','Matchups',pick('team_total','Over 137.5',-110,{teamId:'a'})),
 one('Player Head-to-Head','Players',pick('player_h2h','Brock Purdy',100,{kind:'player',matchupLabel:'Brock Purdy vs. Jared Goff'})),
 one('Player Points — Over','Players',pick('player_points','Brock Purdy Over 20.5',-110,{kind:'player'})),
 one('Player Points — Under','Players',pick('player_points','Brock Purdy Under 20.5',-110,{kind:'player'})),
 one('Player Milestone','Players',pick('player_milestone','Jacory Croskey-Merritt 10+ Fantasy Points',150,{kind:'player'})),
 one('Position Group','Players',pick('position_group','The 20 Year Rebuild · Starting RBs',120,{kind:'player-group'})),
 ...[['Top Scorer','Diabloo','weekly_top_scorer'],['Lowest Scorer','4 year tank','weekly_lowest_scorer'],['Teams Scoring 150+','Over 5.5 Teams','weekly_team_count'],['Teams Beating Projection','Over 6.5 Teams','weekly_projection_count'],['Any Team Below 100','Yes','weekly_below_threshold'],['Any Team Scoring 200+','Yes','weekly_above_threshold'],['League Average','Over 142.5','weekly_average'],['Highest Score','Over 175.5','weekly_highest_score']].map(([name,label,family])=>one(name,'Weekly Specials',pick(family,label,150,{detail:name,group:'specials',matchupLabel:undefined}))),
 ...[['League Champion','The 20 Year Rebuild','future_champion'],['#1 Pick','4 year tank','future_first_pick'],['Make Playoffs','The 20 Year Rebuild · Make Playoffs','future_playoffs'],['Miss Playoffs','The 20 Year Rebuild · Miss Playoffs','future_playoffs'],['Regular-Season Wins','The 20 Year Rebuild · Over 7.5 Wins','future_win_total'],['First Playoff Clinch Week','Over 10.5','future_first_clinch'],['First Playoff Elimination Week','Under 11.5','future_first_elimination']].map(([name,label,family])=>one(name,'Futures',pick(family,label,200,{kind:'future',group:'futures',matchupLabel:undefined}))),
 {name:'Same-Game Parlay',group:'Parlays',ticket:ticket([pick('spread','The 20 Year Rebuild +3.5'),pick('match_total','Over 275.5')])},
 {name:'Multi-Game Parlay',group:'Parlays',ticket:ticket([pick('moneyline','The 20 Year Rebuild',140),pick('match_total','Under 310.5',-110,{id:'second-total',group:'c:d',matchupLabel:'Diabloo vs. Hellbean'})], 'Open',{odds:358})},
 {name:'Boosted Offer',group:'Parlays',ticket:ticket([pick('moneyline','The 20 Year Rebuild',140),pick('match_total','Under 310.5',-110,{id:'second-total',group:'c:d',matchupLabel:'Diabloo vs. Hellbean'})], 'Open',{odds:448,profitBoost:25})},
 ...[['Won','✅'],['Lost','❌'],['Push','🟠'],['Voided','⚪']].map(([status])=>({name:status+' Ticket',group:'Results',ticket:ticket([pick('match_total','Over 275.5',-110,{result:{status,summary:'Sample result'}})],status)})),
];
