import test from 'node:test';
import assert from 'node:assert/strict';
import {isPriorityTarget,orderSearchTargets} from './policy';
import type {AcquisitionTarget} from './types';

const hour=3_600_000,now=Date.parse('2026-12-11T20:00:00Z');
const at=(hoursAgo:number)=>new Date(now-hoursAgo*hour).toISOString();
const target=(id:number,origin:AcquisitionTarget['origin'],wantedHoursAgo:number,searchedHoursAgo:number|null):AcquisitionTarget=>({
  id,lidarr_album_id:id,lidarr_artist_id:id,origin,artist:'',title:'',status:'staged',quality_phase:'lossless',download_hash:null,
  attempts_today:0,attempts_day:null,last_search_at:searchedHoursAgo==null?null:at(searchedHoursAgo),next_retry_at:null,first_queued_at:null,
  last_progress_at:null,last_size_left:null,source_name:null,imported_at:null,last_release_guid:null,created_at:at(wantedHoursAgo),
});

test('a discovery album stops claiming priority search slots after its first day, like a wanted album',()=>{
  assert.equal(isPriorityTarget(target(1,'playlist',2,null),now),true);
  assert.equal(isPriorityTarget(target(2,'playlist',48,6),now),false);
  assert.equal(isPriorityTarget(target(3,'migration',48,6),now),false);
  assert.equal(isPriorityTarget(target(4,'user',48*30,6),now),true);
});

test('wanted albums are searched before discovery albums at every stage',()=>{
  const fresh=orderSearchTargets([target(1,'playlist',1,null),target(2,'migration',2,null),target(3,'user',300,null)],now);
  assert.deepEqual(fresh.map(t=>t.id),[3,2,1]);
  // A long-wanted album last searched days ago comes before a discovery album searched hours ago.
  const backlog=orderSearchTargets([target(4,'playlist',96,6),target(5,'migration',2000,120)],now);
  assert.deepEqual(backlog.map(t=>t.id),[5,4]);
});
