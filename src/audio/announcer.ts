import type { Sound } from './audio';
/** What the announcer says in a match, worded exactly as recorded. Clip files are named <event>-<n>. */
export const LINES: Record<string, string[]> = {
  kickoff: ['Welcome to the underground!', 'No referee. No excuses. Let’s play!', 'Four walls, one ball, zero mercy!', 'Somebody’s ego is leaving here in a bag!'],
  goal: ['That ball had a family!', 'Put it in the scrapbook!', 'Ohhh, tuck that one in and read it a story!', 'Goooooal! Turn the lights on, it’s over there!', 'Filed under... goodnight!', 'Nothing but net and disrespect!'],
  longgoal: ['From way downtown! From another neighborhood!', 'That was launched from the parking lot!'],
  bicyclegoal: ['Upside down and inside the net!', 'Gravity just filed a complaint!'],
  wallgoal: ['That wall just got an assist!', 'Off the wall! That’s the name on the door!'],
  tapin: ['They all count, baby!', 'Home alone with the snacks!'],
  own: ['Oh no. Wrong mailbox!', 'Scored on your own landlord!'],
  hattrick: ['Hat trick! Take the hat! Take my hat!', 'That’s three! Somebody call the hat store!'],
  level: ['All square! We got ourselves a ball game!', 'Tied up! Nobody’s going home early!'],
  ankle: ['Somebody get that defender a map!', 'Sent to another zip code!', 'Check the floor for ankles!', 'Looking for the ball. Looking for some dignity!', 'Sit! Good defender!'],
  nutmeg: ['Ohhh! Through the legs!', 'Close the gate, close the gate!', 'Walked right through the front door!'],
  save: ['Not in this house!', 'The keeper said no thank you!', 'Get that out of here!', 'Had time to sign it on the way!'],
  bigsave: ['What a save! Check the pulse!', 'Robbery! Call somebody!'],
  post: ['Off the iron! Somebody check the replay!', 'That post is going to need therapy!'],
  tackle: ['Clean pocket picked!', 'Took that like it was mine!'],
  heated: ['It’s getting warm in here!', 'They’re cooking now!'],
  onfire: ['Open a window! They are on fire!', 'Somebody call the fire marshal!'],
  ready: ['Mayhem is loaded! Do something stupid!', 'The meter’s full! The roof is nervous!'],
  mayhem: ['Mayhem! Everybody hold something!', 'Lights down! Here it comes!', 'Oh, they’re really doing it!'],
  mayhemgoal: ['That’s two! That is two! Pay them double!', 'Absolute, certified mayhem!'],
  counter: ['Denied! Read the whole script!', 'Mayhem cancelled! Refunds at the door!'],
  wallpass: ['Bank’s open!', 'Geometry! Your teacher was right!'],
  half: ['Halftime! Tie your shoes, find your pride!', 'That’s the half! Drink some water, make some choices!'],
  overtime: ['Golden goal! Next one goes home happy!', 'Next goal wins! Nobody blink!'],
  win: ['That’s the ball game! Rule the underground!', 'It’s over! Sweep up what’s left!'],
  close: ['Clock’s running out! Do something!', 'Seconds left! Legends or strangers!'],
  lose: ['Tough night. Walk it off, champ.', 'Shake hands. Then go practice.', 'The scoreboard is not your friend tonight.'],
  blowout: ['They are running away with this!', 'Somebody stop the bleeding!'],
  freestyle: ['Where do you even learn that?', 'That is not in the manual!', 'Do it again! Do it again!', 'Oh, that’s just rude!'],
};
/** Said over the opening shot of each arena. */
export const ARENA_CALLS: Record<string, string> = {
  foundry: 'Live from THE FOUNDRY, Los Angeles!',
  borough: 'Live from THE BOROUGH, New York City!',
  afterhours: 'It’s AFTER HOURS in Miami!',
  sotano: 'Three floors down in Mexico City, this is EL SÓTANO!',
  rooftop: 'Forty floors up in Rio de Janeiro! Welcome to THE ROOFTOP!',
  platform: 'Deep under London, this is PLATFORM ZERO!',
  docks: 'Salt in the air in Amsterdam! Welcome to THE DOCKS!',
  bunker: 'Red lights only in Berlin! You are in THE BUNKER!',
  neon: 'Basement nine, Tokyo! The NEON DISTRICT!',
  highroller: 'Place your bets in Las Vegas! This is HIGH ROLLERS!',
  thunderdome: 'No address. No mercy. Welcome to THE THUNDERDOME!',
};
export const CLIPS = Object.entries(LINES).flatMap(([k, v]) => v.map((_, i) => `${k}-${i}`));
/** Picks lines without repeating itself and keeps quiet when it has just spoken. */
export class Announcer {
  used: Record<string, number[]> = {}; quiet = 0; caption: (t: string) => void = () => 0; s: Sound; on = true;
  constructor(s: Sound) { this.s = s; }
  update(dt: number) { this.quiet = Math.max(0, this.quiet - dt); }
  call(key: string, priority = 0, chance = 1) {
    if (!this.on || Math.random() > chance || (this.quiet > 0 && priority < 2) || (this.quiet > 3.2 && priority < 3)) return; const L = LINES[key]; if (!L) return; let u = (this.used[key] ??= []); if (u.length >= L.length) u = this.used[key] = u.slice(-1); const free = L.map((_, i) => i).filter((i) => !u.includes(i)), i = free[Math.floor(Math.random() * free.length)] ?? 0; u.push(i); this.quiet = 5 + Math.random() * 3 - priority; this.s.say(`${key}-${i}`, L[i]); this.caption(L[i]);
  }
  /** Introduces the arena, then stays out of the way until he has finished. */
  arena(id: string) { const t = ARENA_CALLS[id]; if (!this.on || !t) return; this.quiet = (this.s.len('at-' + id) || 2.5) + 1; this.s.say('at-' + id, t); this.caption(t); }
  /** Menu and event call-outs, which play in or out of a match. */
  shout(...clips: string[]) { void this.s.speak(clips); }
}
