import test from "node:test";
import assert from "node:assert/strict";
import {conflictingAlbum,matchesAlbum,releaseQuality,repairedTitle, type CatalogAlbum} from "./matching";
const album=(title:string,releaseDate='1975-01-01'):CatalogAlbum=>({id:1,artistId:1,title,releaseDate,monitored:true});
const item=(title:string,extra={})=>({title,...extra});
test('source credits may omit an explicitly quoted canonical nickname without accepting other artists or live versions',()=>{
 const target=album('Welcome to Jamrock','2005-09-12'),artist='Damian “Jr. Gong” Marley';
 assert.equal(matchesAlbum(item('Damian Marley - Welcome to Jamrock 2005 (FLAC)'),target,artist),true);
 assert.equal(matchesAlbum(item('Damian “Jr. Gong” Marley - Welcome to Jamrock FLAC'),target,artist),true);
 assert.equal(matchesAlbum(item('Ziggy Marley - Welcome to Jamrock FLAC'),target,artist),false);
 assert.equal(matchesAlbum(item('Damian Marley - Welcome to Jamrock Live FLAC'),target,artist),false);
 assert.equal(matchesAlbum(item('Queen - Queen (1973) FLAC'),album('Queen','1973-01-01'),'“Queen”'),false);
 assert.equal(matchesAlbum(item('Queen - Queen (1973) FLAC'),album('Queen','1973-01-01'),'“Queen”',{artist:{id:1},albums:[{id:1}]}),true);
});
test('short catalogue aliases cannot turn studio audio into a cast recording or a meditation edition into the standard album',()=>{
 const broadway={...album('American Idiot: The Original Broadway Cast Recording','2010-01-01'),releases:[{title:'American Idiot'}]};
 const raw=item('Green Day - American Idiot (2004) [2012 Remastered Hi-Res 24-48] FLAC 88');
 assert.equal(matchesAlbum(raw,broadway,'Green Day'),false);
 assert.equal(matchesAlbum(raw,broadway,'Green Day',{artist:{id:1},albums:[{id:1}]}),false);
 assert.equal(matchesAlbum(item('Green Day - American Idiot The Original Broadway Cast Recording (2010) FLAC'),broadway,'Green Day'),true);
 assert.equal(matchesAlbum(item('Green Day - American Idiot Original Broadway Cast (2010) FLAC'),broadway,'Green Day'),true);
 assert.equal(matchesAlbum(item('Above & Beyond - Flow State Meditations (2020) FLAC'),album('Flow State','2019-01-01'),'Above & Beyond'),false);
 assert.equal(matchesAlbum(item('Above & Beyond - Flow State (2019) FLAC'),album('Flow State','2019-01-01'),'Above & Beyond'),true);
});
test('a shared studio title is insufficient evidence for a multi-album box set',()=>{
  const box={...album('Catch a Fire','2006-10-04'),disambiguation:'Disk Union box set',releases:[{title:'Catch a Fire',mediumCount:11}]};
  assert.equal(matchesAlbum(item('Bob Marley & The Wailers - Catch A Fire (50th Anniversary) (2023 Reggae) FLAC'),box,'Bob Marley & The Wailers'),false);
  assert.equal(matchesAlbum(item('Bob Marley & The Wailers - Catch A Fire 11CD FLAC'),box,'Bob Marley & The Wailers'),true);
});
test('explicit 24-bit evidence survives truncated indexer titles without inferring quality from file size',()=>{
  const quality={quality:{name:'FLAC'}};
  assert.equal(releaseQuality({title:'Artist - Album [Flac 24 96 LP]',quality}),'FLAC 24bit');
  assert.equal(releaseQuality({title:'Artist - Album [Flac 2..',quality,guid:'1_magnet:?xt=urn:btih:abc&dn=Artist+-+Album+[FLAC+24-96]'}),'FLAC 24bit');
  assert.equal(releaseQuality({title:'Artist - 24 Carat Gold [FLAC]',quality,size:3e9}),'FLAC');
  assert.equal(releaseQuality({title:'Artist - Album [24bit]',quality:{quality:{name:'MP3-320'}}}),'MP3-320');
});
test('recognizes actual parser failures without accepting similar recordings',()=>{
  assert.ok(matchesAlbum(item('Quincy Jones - Big Band Bossa Nova (Original Album Plus Bonus Tracks 1962) (1962 Pop) [Flac 16-44]'),album('Big Band Bossa Nova','1962-01-01'),'Quincy Jones'));
  assert.equal(matchesAlbum(item('Quincy Jones - Big Band Bossa Nova (The Lost Album) FLAC'),album('Big Band Bossa Nova','1962-01-01'),'Quincy Jones'),false);
  assert.ok(matchesAlbum(item('Green Day  ¡Uno   (2012) [FLAC] 88'),album('¡Uno!','2012-01-01'),'Green Day'));
  assert.ok(matchesAlbum(item('Bob-Marley- -The-Wailers--Rastaman-Vibration-(UHQR)-PBTHAL-(1976-Reggae)-[Flac-2..'),album('Rastaman Vibration','1976-01-01'),'Bob Marley & The Wailers'));
  assert.ok(matchesAlbum(item('Metallica &amp; The San Francisco Symphony   S&amp;M2 FLAC'),album('S&M2','2020-01-01'),'Metallica'));
  assert.ok(matchesAlbum(item('Dire Straits And Mark Knopfler The Best Of: Private Investigations (2005) FLAC'),album('The Best of Dire Straits & Mark Knopfler: Private Investigations','2005-01-01'),'Dire Straits'));
  assert.ok(matchesAlbum(item('Fleetwood Mac - Fleetwood Mac (1975) FLAC',{albumTitle:'Fleetwood Mac'}),album('Fleetwood Mac'),'Fleetwood Mac'));
  assert.equal(matchesAlbum(item('Fleetwood Mac - Fleetwood Mac 1975 to 1987 (2025) FLAC',{albumTitle:'Fleetwood Mac'}),album('Fleetwood Mac'),'Fleetwood Mac'),false);
  assert.equal(matchesAlbum(item('Fleetwood Mac - Fleetwood Mac Live 1975 FLAC',{albumTitle:'Fleetwood Mac'}),album('Fleetwood Mac'),'Fleetwood Mac'),false);
  assert.equal(matchesAlbum(item('Delores Keane - The Best of FLAC'),album('The Best of Keane'),'Keane'),false);
  assert.equal(matchesAlbum(item('The Beatles - Yellow Submarine (Instrumentals) FLAC'),album('Yellow Submarine'),'The Beatles'),false);
  assert.equal(matchesAlbum(item('Solomun - Nobody Is Not Loved Remixed (2022) FLAC'),album('Nobody Is Not Loved','2021-01-01'),'Solomun'),false);
  assert.equal(matchesAlbum(item('Aim - Cold Water Music EP (2000) FLAC'),album('Cold Water Music','1999-01-01'),'Aim'),false);
  assert.equal(matchesAlbum(item('Hidden-Orchestra--Archipelago-(Source-Materials)-(2022)-Mp3-320kbps',{albumTitle:'Archipelago'}),album('Archipelago','2012-01-01'),'Hidden Orchestra'),false);
  assert.ok(matchesAlbum(item('Hidden Orchestra - Archipelago (2012) FLAC'),album('Archipelago','2012-01-01'),'Hidden Orchestra'));
});
test('repairs retain source identity and reject other albums even when the parser cannot resolve them',()=>{
  assert.equal(conflictingAlbum(item('Bob Marley & The Wailers - Rastaman Vibration (UHQR) (1976 Reggae) FLAC'),album('Rastaman Vibration'),[{...album('Reggae'),id:2}],'Bob Marley & The Wailers'),false);
  assert.equal(conflictingAlbum(item('Bob Marley & The Wailers - Rastaman Vibration Reggae FLAC'),album('Rastaman Vibration'),[{...album('Reggae'),id:2}],'Bob Marley & The Wailers'),false);
  const target=album('Labyrinth','2020-01-01');
  assert.equal(conflictingAlbum(item('Khatia Buniatishvili - Labyrinth Ephemera (2024) FLAC'),target,[{...album('Labyrinth Ephemera'),id:2}],'Khatia Buniatishvili'),true);
  assert.equal(conflictingAlbum(item('Khatia Buniatishvili - Labyrinth (2020) FLAC'),target,[{...album('Labyrinth Ephemera'),id:2}],'Khatia Buniatishvili'),false);
  const first=repairedTitle({title:'Khatia Buniatishvili Labyrinth',guid:'source-one'},target,'Khatia Buniatishvili');
  assert.match(first,/\[src-[a-p]{12}\]$/);
  assert.notEqual(first,repairedTitle({title:'Khatia Buniatishvili Labyrinth',guid:'source-two'},target,'Khatia Buniatishvili'));
});
test('artist aliases require a verified original native identity and cannot waive recording variants',()=>{
  const target=album('Soul Rebels','1970-01-01');
  const source=item('Bob Marley - Soul Rebels (1970) FLAC');
  assert.equal(matchesAlbum(source,target,'Bob Marley & The Wailers'),false);
  assert.equal(matchesAlbum(source,target,'Bob Marley & The Wailers',{artist:{id:1},albums:[{id:1}]}),true);
  assert.equal(matchesAlbum(source,target,'Bob Marley & The Wailers',{artist:{id:2},albums:[{id:1}]}),false);
  assert.equal(matchesAlbum(item('Bob Marley - Soul Rebels (Source Materials) FLAC'),target,'Bob Marley & The Wailers',{artist:{id:1},albums:[{id:1}]}),false);
});
test('does not confuse volumes, compilation fragments, or ambiguous generic titles',()=>{
  assert.equal(matchesAlbum(item('Queen - Greatest Hits I,II,III FLAC'),album('Greatest Hits I & II'),'Queen'),false);
  const past={...album('Past Masters Volumes One & Two'),releases:[{title:'Past Masters Volume Two'}]};
  assert.equal(matchesAlbum(item('The Beatles - Past Masters Volume Two FLAC'),past,'The Beatles'),false);
  assert.equal(matchesAlbum(item('Bob Marley & The Wailers - Legend The Best of Bob Marley FLAC',{rejected:true}),album('Best of Bob Marley'),'Bob Marley & The Wailers'),false);
  const generic=album('Greatest Hits','1981-01-01'),release=item('Queen - Greatest Hits (1981) FLAC');
  assert.equal(matchesAlbum(release,generic,'Queen'),false);
  assert.equal(matchesAlbum(release,generic,'Queen',{artist:{id:1},albums:[{id:1}]}),true);
  assert.equal(matchesAlbum(release,generic,'Queen',{artist:{id:1},albums:[{id:2}]}),false);
  assert.equal(matchesAlbum(release,generic,'Queen',{artist:{id:1},albums:[{id:1},{id:2}]}),false);
  assert.equal(matchesAlbum(item('Queen - Greatest Hits III (1981) FLAC'),generic,'Queen',{artist:{id:1},albums:[{id:2}]}),false);
});
test('a release whose name continues past the album title is a different album',()=>{
  const reject=(title:string,target:CatalogAlbum,artist:string)=>assert.equal(matchesAlbum(item(title),target,artist),false,title);
  reject('Various Artists - Fast Soul Music 2 (2018) [FLAC]',album('Fast Soul Music','2015-01-01'),'Various Artists');
  reject('Desert Dwellers - 2022 - Breath Portal to Stillness [FLAC]',album('Breath','2022-01-01'),'Desert Dwellers');
  reject('Ella Fitzgerald & Louis Armstrong - Ella & Louis For Lovers (Deluxe Edition) FLAC',album('Ella and Louis','1956-01-01'),'Ella Fitzgerald');
  reject('Various Artists - Music to Relax (2025) Mp3 320kbps [PMEDIA]',album('Relax','2004-01-01'),'Various Artists');
  reject('Various Artists - Old But Gold 60&#039;s (2022) Mp3 320kbps [PMEDIA]',album("60's Gold",'2009-01-01'),'Various Artists');
  reject('Various Artists - 100 Greatest Movie Hits (2025) Mp3 320kbps',album('100 Movie Hits','2012-01-01'),'Various Artists');
  reject('Moby - Play The B Sides 2000 ( + 5 bonus track) (FLAC)',album('Play & Play: The B Sides','2000-01-01'),'Moby');
});
test('edition, format, year and uploader tags after the album title still match',()=>{
  const accept=(title:string,target:CatalogAlbum,artist:string)=>assert.equal(matchesAlbum(item(title),target,artist),true,title);
  accept('Pink Floyd - Discovery 16CD Box Set (2011) [FLAC]',album('Discovery','2011-01-01'),'Pink Floyd');
  accept('Janis Joplin - The Woodstock Experience 2009 [FLAC] [h33t] - Kitlope',album('The Woodstock Experience','2009-01-01'),'Janis Joplin');
  accept('All Good Things - 2021 - A Hope In Hell (FLAC)',album('A Hope in Hell','2021-01-01'),'All Good Things');
  accept('Jon Hopkins [2001] Opalescent [FLAC - OGG - MP3]',album('Opalescent','2001-01-01'),'Jon Hopkins');
  accept('Massive_Attack-Heligoland-2010-FLAC-GROUP',album('Heligoland','2010-01-01'),'Massive Attack');
  accept('Cat Stevens On The Road To Findout_ Greatest Hits(Deluxe) 2025.WEB.FLAC',{...album('On the Road to Findout','2025-01-01'),disambiguation:'Greatest Hits'},'Cat Stevens');
  accept('Sam Cooke - The Man Who Invented Soul (4 CD) (2000, FLAC) vtwin88cube',album('The Man Who Invented Soul','2000-01-01'),'Sam Cooke');
  accept('Ike and Tina Turner - Proud Mary - The Best Of Ike and Tina Turner (1991) FLAC',album('Proud Mary: The Best of Ike & Tina Turner','1991-01-01'),'Ike & Tina Turner');
});
test('an album title containing brackets still matches its own release name',()=>{
  const target=album('Joe Walsh’s Greatest Hits (Little Did He Know…)','1997-01-01');
  assert.equal(matchesAlbum(item('Joe Walsh - Joe Walsh’s Greatest Hits (Little Did He Know…) (1997) [FLAC]'),target,'Joe Walsh'),true);
});
test('the album type, the artist credit and anniversary editions may follow the title',()=>{
  assert.ok(matchesAlbum(item('Rodriguez  Searching For Sugar Man  Soundtrack  2012  320Kbps'),{...album('Searching for Sugar Man','2012-01-01'),secondaryTypes:['Soundtrack']},'Rodriguez'));
  assert.ok(matchesAlbum(item('CURTIS FULLER - BLUES-ETTE CURTIS FULLER_iso'),album('Blues-ette','1959-01-01'),'Curtis Fuller'));
  assert.ok(matchesAlbum(item('Arlo Guthrie Alice s Restaurant 50th Anniversary (2016) FLAC'),album("Alice's Restaurant",'1967-01-01'),'Arlo Guthrie'));
  assert.ok(matchesAlbum(item('Jacob Garchik - The Heavens- The Atheist Gospel Trombone Album'),{...album('The Heavens','2012-01-01'),disambiguation:'The Atheist Gospel Trombone Album'},'Jacob Garchik'));
  assert.equal(matchesAlbum(item('Curtis Fuller - Blues-Ette Part II (1993) [EAC-APE]'),album('Blues-ette','1959-01-01'),'Curtis Fuller'),false);
  assert.equal(matchesAlbum(item('TOSCA - Suzuki in Dub 2000 (FLAC)'),album('Suzuki','2000-01-01'),'Tosca'),false);
});
test('words before the title name a different release; labels in square brackets do not',()=>{
  assert.equal(matchesAlbum(item('Tosca - Music to Relax (2004) FLAC'),album('Relax','2004-01-01'),'Tosca'),false);
  assert.equal(matchesAlbum(item('Kid Loco - 1999 - Prelude to a Grand Love Story'),album('A Grand Love Story','1997-01-01'),'Kid Loco'),false);
  assert.ok(matchesAlbum(item('Jon Hopkins - Singularity [Domino - RUG939D1]-2018'),album('Singularity','2018-01-01'),'Jon Hopkins'));
  assert.ok(matchesAlbum(item('Pink Floyd - Discovery (16CD Box Set) (2011) [FLAC]'),album('Discovery','2011-01-01'),'Pink Floyd'));
  assert.ok(matchesAlbum(item('Desert Dwellers - 2022 Breath (FLAC)'),album('Breath','2022-01-01'),'Desert Dwellers'));
});
test('RuTracker genre and format tags after the year or format are release metadata',()=>{
  const target=album('Heligoland','2010-02-08'),artist='Massive Attack';
  assert.ok(matchesAlbum(item('Massive Attack - Heligoland - 2010, FLAC (Trip-Hop) (tracks) [3LP] [24/96]'),target,artist));
  assert.ok(matchesAlbum(item('Massive Attack - Heligoland - 2010, FLAC , lossless (Trip Hop) (Japanese Edition) (tracks+.cue)'),target,artist));
  assert.equal(matchesAlbum(item('Massive Attack - Bullet Boy, Heligoland - 2005-2010, FLAC , lossless (Trip Hop) (bonus edition) (tracks) [WEB]'),target,artist),false);
  // Brackets inside the title area still identify the release.
  assert.equal(matchesAlbum(item('Massive Attack - Heligoland (Remix Sessions) - 2010, FLAC (Trip-Hop) (tracks)'),target,artist),false);
});
test('a country code after the title is an edition note',()=>{
  assert.ok(matchesAlbum(item('Mylene Farmer Anamorphosee FR CD FLAC 1995 DeVOiD'),album('Anamorphosée','1995-01-01'),'Mylène Farmer'));
  assert.equal(matchesAlbum(item('Bob Marley & The Wailers - Kaya 40'),album('Kaya','1978-01-01'),'Bob Marley & The Wailers'),false);
});
