// data.js — every named thing in House of Stones: rival teams, the campaign,
// ice conditions, shot types, feats and the words the skips say. Pure data;
// the engine and renderer read it, nothing here touches the DOM.

export const GAME_TITLE = 'HOUSE OF STONES';
export const GAME_SUBTITLE = 'Curling on the Long Ice';
export const PLAYER_TEAM = { name: 'You · Frosthaven', short: 'YOU', colour: '#e63b2e', dark: '#8f1d14', skip: 'You' };

// Eight rival rinks, weakest to strongest. skill 0..1 drives AI shot error,
// aggression drives take-out appetite, sweep is how hard their sweepers work.
export const RIVAL_TEAMS = [
  { id: 'pond', name: 'Pond Beginners', short: 'POND', colour: '#3f8f5f', dark: '#1f5c39', skip: 'Marta', skill: 0.22, aggression: 0.25, sweep: 0.3,
    motto: 'We swept the pond ourselves.', hello: 'First time on real ice? Mind the house — it bites.', win: 'Beginner\'s luck, surely.', lose: 'Back to the pond for us.' },
  { id: 'dock', name: 'Dockside Regulars', short: 'DOCK', colour: '#2e6fb7', dark: '#174a80', skip: 'Old Bram', skill: 0.34, aggression: 0.45, sweep: 0.4,
    motto: 'Thirty winters, same brooms.', hello: 'We play slow and we play heavy, kid.', win: 'The dock keeps its stones.', lose: 'Hm. The tide took that one.' },
  { id: 'pine', name: 'Pinewood Curling Club', short: 'PINE', colour: '#7a4fa3', dark: '#4c2c6e', skip: 'Sella', skill: 0.46, aggression: 0.4, sweep: 0.55,
    motto: 'Draw weight is a religion.', hello: 'We do not chase stones. We invite them home.', win: 'The house was ours all along.', lose: 'A fine draw beats a loud take-out. Noted.' },
  { id: 'forge', name: 'Forge Town Hammers', short: 'FORGE', colour: '#d97b16', dark: '#8a4a08', skip: 'Kett', skill: 0.55, aggression: 0.85, sweep: 0.5,
    motto: 'If it stands, it falls.', hello: 'Guards? We call those targets.', win: 'Clang. That is the sound of losing.', lose: 'You hid your stones well. Cowardly. Effective.' },
  { id: 'harbour', name: 'Harbour Lights', short: 'HARB', colour: '#159a9c', dark: '#0a5e60', skip: 'Ines', skill: 0.63, aggression: 0.55, sweep: 0.7,
    motto: 'We read ice like weather.', hello: 'The frost is honest tonight. Are you?', win: 'The lights stay lit.', lose: 'Even lighthouses blink sometimes.' },
  { id: 'velvet', name: 'Velvet Rink Society', short: 'VELV', colour: '#c2185b', dark: '#7a0f3a', skip: 'Odette', skill: 0.72, aggression: 0.5, sweep: 0.8,
    motto: 'Elegance is a scoring stone.', hello: 'Darling, we freeze stones for breakfast.', win: 'Grace prevails, as scheduled.', lose: 'Rude. Brilliant, but rude.' },
  { id: 'north', name: 'Northwall Veterans', short: 'NORTH', colour: '#455a7a', dark: '#26334a', skip: 'General Hald', skill: 0.82, aggression: 0.7, sweep: 0.85,
    motto: 'Every end is a campaign.', hello: 'I have taken houses with worse odds than these.', win: 'The wall holds.', lose: 'A breach. We shall study it.' },
  { id: 'crown', name: 'The Crown Rink', short: 'CROWN', colour: '#b8860b', dark: '#6e5106', skip: 'Queen Asta', skill: 0.92, aggression: 0.65, sweep: 0.95,
    motto: 'The button is a throne.', hello: 'Many have slid this sheet. The house remembers none of them.', win: 'The crown does not blink.', lose: 'Then the house has a new keeper. Well slid.' },
];

// Twelve campaign matches over the eight rinks; later rematches run longer
// ends on trickier ice. ends = ends in the match, ice indexes ICE_CONDITIONS.
export const CAMPAIGN = [
  { rival: 'pond', ends: 4, ice: 0, venue: 'Frosthaven Village Rink', note: 'Learn the sheet. Marta will not punish a loose draw.' },
  { rival: 'dock', ends: 4, ice: 1, venue: 'Dockside Shed', note: 'Heavy ice, heavy stones. Bring take-out weight.' },
  { rival: 'pine', ends: 6, ice: 0, venue: 'Pinewood Hall', note: 'Sella draws behind guards. Freeze her out.' },
  { rival: 'forge', ends: 6, ice: 2, venue: 'Forge Town Arena', note: 'Kett peels everything. Free guards are your friends.' },
  { rival: 'harbour', ends: 6, ice: 3, venue: 'Harbour Lights Rink', note: 'Frosty patches steal speed late in the slide.' },
  { rival: 'pond', ends: 6, ice: 4, venue: 'The Frozen Pond, Again', note: 'Marta has been practising. So has the wind.' },
  { rival: 'velvet', ends: 8, ice: 2, venue: 'Velvet Rink Society', note: 'Odette freezes to your shot stone. Answer in kind.' },
  { rival: 'dock', ends: 8, ice: 5, venue: 'Dockside, Midwinter', note: 'Old Bram on glass ice. Every gram of weight shows.' },
  { rival: 'north', ends: 8, ice: 3, venue: 'Northwall Bastion', note: 'The General plans three stones deep.' },
  { rival: 'harbour', ends: 10, ice: 4, venue: 'Harbour Lights, Storm Night', note: 'Ten ends. Ines reads a changing sheet.' },
  { rival: 'velvet', ends: 10, ice: 5, venue: 'The Velvet Final Salon', note: 'Glass ice and a society that never blinks.' },
  { rival: 'crown', ends: 10, ice: 6, venue: 'The Crown Rink', note: 'Queen Asta. Ten ends for the house itself.' },
];

// Ice changes the friction and the curl. friction is stone deceleration in
// m/s^2; curl scales the lateral bend; frost adds speed patches (seeded).
export const ICE_CONDITIONS = [
  { id: 'club', name: 'Club Ice', friction: 0.5, curl: 1.0, frost: 0, blurb: 'Honest pebble, honest curl.' },
  { id: 'heavy', name: 'Heavy Ice', friction: 0.62, curl: 0.8, frost: 0, blurb: 'Slow sheet: throw firm, sweep early.' },
  { id: 'keen', name: 'Keen Ice', friction: 0.42, curl: 1.15, frost: 0, blurb: 'Fast and swingy. Respect the bend.' },
  { id: 'frosty', name: 'Frosty Patches', friction: 0.52, curl: 1.0, frost: 0.5, blurb: 'Pale frost patches grab the stone.' },
  { id: 'swing', name: 'Swingy Ice', friction: 0.47, curl: 1.45, frost: 0.2, blurb: 'Big curl. Aim wide, trust the turn.' },
  { id: 'glass', name: 'Glass Ice', friction: 0.36, curl: 0.9, frost: 0, blurb: 'Barely any friction. Feather weight only.' },
  { id: 'crown', name: 'Crown Ice', friction: 0.44, curl: 1.3, frost: 0.35, blurb: 'The Queen\'s sheet: fast, swingy, alive.' },
];

// Four called shots. speed is the suggested delivery speed in m/s on club
// ice; the game rescales it for the ice in play.
export const SHOT_TYPES = [
  { id: 'draw', key: '1', name: 'Draw', speed: 5.4, blurb: 'Slide into the house and stop counting.' },
  { id: 'guard', key: '2', name: 'Guard', speed: 5.05, blurb: 'Park short of the house and shield what matters.' },
  { id: 'freeze', key: '3', name: 'Freeze', speed: 5.6, blurb: 'Come to rest touching their shot stone.' },
  { id: 'takeout', key: '4', name: 'Take-out', speed: 7.6, blurb: 'Hit their stone and send it out of the house.' },
];

export const MODES = [
  { id: 'campaign', name: 'Campaign', blurb: '12 matches, 8 rival rinks, one house to take.' },
  { id: 'quick', name: 'Quick Match', blurb: 'Pick a rival, pick the ends, slide.' },
  { id: 'endless', name: 'Endless Ends', blurb: 'End after end against ever-sharper skips. Three lost ends and the night is over.' },
];

// Twenty-four feats. check names the event the game tests for.
export const FEATS = [
  { id: 'first-stone', name: 'First Stone', blurb: 'Deliver your first stone.', check: 'deliver' },
  { id: 'button', name: 'On the Button', blurb: 'Stop a stone within 30 cm of the tee.', check: 'button' },
  { id: 'guard-duty', name: 'Guard Duty', blurb: 'Leave a guard in the free guard zone.', check: 'guard' },
  { id: 'first-takeout', name: 'First Blood', blurb: 'Take out an opposing stone.', check: 'takeout' },
  { id: 'double', name: 'Double Trouble', blurb: 'Remove two opposing stones with one shot.', check: 'double' },
  { id: 'freeze-frame', name: 'Freeze Frame', blurb: 'Freeze onto the opposing shot stone.', check: 'freeze' },
  { id: 'sweep-save', name: 'Sweep Save', blurb: 'Sweep a stone over the hog line that would have died short.', check: 'sweep-save' },
  { id: 'big-end', name: 'Big End', blurb: 'Score 3 or more in one end.', check: 'big-end' },
  { id: 'steal', name: 'The Steal', blurb: 'Score in an end where they hold the hammer.', check: 'steal' },
  { id: 'blank', name: 'Blank Canvas', blurb: 'Blank an end to keep the hammer.', check: 'blank' },
  { id: 'hammer-time', name: 'Hammer Time', blurb: 'Score with the last stone of an end.', check: 'hammer-score' },
  { id: 'comeback', name: 'Comeback', blurb: 'Win a match you trailed by 3 or more.', check: 'comeback' },
  { id: 'shutout', name: 'Shutout', blurb: 'Win a match without conceding a point.', check: 'shutout' },
  { id: 'extra-end', name: 'Extra End', blurb: 'Win a match in an extra end.', check: 'extra-end-win' },
  { id: 'campaign-1', name: 'Village Champion', blurb: 'Win campaign match 1.', check: 'campaign-win-1' },
  { id: 'campaign-6', name: 'Halfway House', blurb: 'Win campaign match 6.', check: 'campaign-win-6' },
  { id: 'campaign-12', name: 'Keeper of the House', blurb: 'Beat the Crown Rink and finish the campaign.', check: 'campaign-win-12' },
  { id: 'endless-5', name: 'Night Owl', blurb: 'Survive 5 ends in Endless Ends.', check: 'endless-5' },
  { id: 'endless-10', name: 'Dawn Patrol', blurb: 'Survive 10 ends in Endless Ends.', check: 'endless-10' },
  { id: 'century', name: 'Century of Stones', blurb: 'Deliver 100 stones in total.', check: 'stones-100' },
  { id: 'sharpshooter', name: 'Sharpshooter', blurb: 'Land 25 stones in the house in total.', check: 'house-25' },
  { id: 'peeler', name: 'The Peeler', blurb: 'Take out 25 opposing stones in total.', check: 'takeouts-25' },
  { id: 'curler', name: 'Master of Curl', blurb: 'Score with a stone that curled over a metre.', check: 'curl-metre' },
  { id: 'all-ice', name: 'Every Sheet', blurb: 'Play on all 7 ice conditions.', check: 'all-ice' },
];

export const SKIP_CALLS = {
  sweep: ['SWEEP! SWEEP!', 'HARD! HARD!', 'Brush it home!', 'Yes! Yes! Yes!'],
  whoa: ['Whoa… whoa.', 'Off! Off the brush!', 'Let it curl…'],
  takeout: ['Got it!', 'Clean hit!', 'Out it goes!'],
  miss: ['It sailed on by…', 'Too much weight.', 'The ice says no.'],
  draw: ['That will count.', 'Lovely weight.', 'Right where we called it.'],
};

export const CROWD_LINES = [
  'The village holds its breath…', 'Somebody brought a cowbell.', 'Hot cider at the boards!',
  'That stone had a family.', 'The skip is doing maths on a napkin.',
];
