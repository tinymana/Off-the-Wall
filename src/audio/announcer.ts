import type { Sound } from './audio';
/** Every line is written for this game. Keys double as clip file names: <event>-<n>. */
export const LINES: Record<string, string[]> = {
  kickoff: ['Welcome to the underground!', 'No referee. No excuses. Let’s play!', 'Four walls, one ball, zero mercy!', 'Somebody’s ego is leaving here in a bag!'],
  goal: ['That ball had a family!', 'Put it in the scrapbook!', 'Ohhh, tuck that one in and read it a story!', 'Goooal! Turn the lights on, it’s over there!', 'He filed that under “goodnight”!', 'Nothing but net and disrespect!'],
  longgoal: ['From way downtown! From another neighborhood!', 'He shot that from the parking lot!'],
  bicyclegoal: ['Upside down and inside the net!', 'Gravity just filed a complaint!'],
  wallgoal: ['That wall just got an assist!', 'Off the wall! That’s the name on the door!'],
  tapin: ['They all count, baby!', 'He was home alone with the snacks!'],
  own: ['Oh no. Wrong mailbox!', 'He just scored on his own landlord!'],
  ankle: ['Somebody get that man a map!', 'He just sent him to another zip code!', 'Check the floor for ankles!', 'He’s looking for the ball. He’s looking for his dignity!', 'Sit! Good defender!'],
  nutmeg: ['OH! Through the legs!', 'Close the gate, man, close the gate!', 'He walked right through the front door!'],
  save: ['Not in this house!', 'The keeper said no thank you!', 'Get that out of here!', 'He had time to sign it on the way!'],
  bigsave: ['What a save! Check the pulse!', 'He stole that one! Call somebody!'],
  post: ['Off the iron! Somebody check the replay!', 'That post is going to need therapy!'],
  tackle: ['Clean pocket picked!', 'He took that like it was his!'],
  heated: ['It’s getting warm in here!', 'They’re cooking now!'],
  onfire: ['Open a window! They are on fire!', 'Somebody call the fire marshal!'],
  ready: ['Mayhem is loaded! Do something stupid!', 'The meter’s full! The roof’s nervous!'],
  mayhem: ['Mayhem! Everybody hold something!', 'Lights down! Here it comes!', 'Oh, they’re really doing it!'],
  mayhemgoal: ['That’s two! That is two! Pay the man double!', 'Absolute, certified mayhem!'],
  counter: ['Denied! He read the whole script!', 'Mayhem cancelled! Refunds at the door!'],
  wallpass: ['Bank’s open!', 'Geometry! Your teacher was right!'],
  half: ['Halftime! Tie your shoes, find your pride!', 'That’s the half! Drink some water, make some choices!'],
  overtime: ['Golden goal! Next one goes home happy!', 'Next goal wins! Nobody blink!'],
  win: ['That’s the ballgame! Rule the underground!', 'It’s over! Sweep up what’s left!'],
  close: ['Clock’s running out! Do something!', 'Seconds left! Legends or strangers!'],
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
}
