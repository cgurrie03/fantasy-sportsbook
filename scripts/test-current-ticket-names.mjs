import assert from 'node:assert/strict';
import {currentTicketNames} from '../visual/src/currentTicketNames.ts';
const row={ticket_legs:[{selection:'Old Team -3.5',accepted_line:-3.5,accepted_odds:-110,matchup:'Old Team vs. Other Old',result_evidence:'Old Team won 140–120',settlement_context:{kind:'spread',team_id:'a',home_team_id:'a',away_team_id:'b'}}]};
const data={book:{payload:{teams:[{id:'a',name:'Current Team'},{id:'b',name:'Current Opponent'}]}},teams:[{id:'a',team_name:'Old Team'},{id:'b',team_name:'Other Old'}]};
const current=currentTicketNames(row,data);
assert.equal(current.ticket_legs[0].selection,'Current Team -3.5');assert.equal(current.ticket_legs[0].matchup,'Current Team vs. Current Opponent');
assert.equal(current.ticket_legs[0].accepted_odds,-110);assert.equal(row.ticket_legs[0].selection,'Old Team -3.5');
console.log('PASS: current names across labels/matchups, unchanged accepted terms and source records.');
