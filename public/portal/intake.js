// Client portal, the Intake tab's questions: how a client likes to hear from us, their move, and how showings work
// at their house. Shared by the page (tab-intake.js) and the server, which accepts only these keys and, for a choice,
// only these options. Answers live in D1 (portal_intake, portal_block) behind the page password; none is ever in this
// file or in git. Codes, passwords and alarm numbers are never asked here: Patrick collects them in person.
//
// A question: [key, label, type, options, help]
//   type: 'one' (pick one), 'many' (pick any; stored joined by ' · '), 'text', 'long', 'date', 'yesno'
//   use:  where the answer goes besides this tab (said under the question): 'showings', 'todo', 'letters', 'sop'
export const INTAKE = [
  {
    id: 'talk', title: 'How we keep in touch',
    dek: 'So news reaches you the way you like it, and no faster or slower than you want.',
    q: [
      ['talk_channel', 'The best way to reach you', 'one', ['Text', 'Call', 'Email']],
      ['talk_urgent', 'For something urgent, such as an offer', 'one', ['Call me', 'Text me', 'Email is fine']],
      ['talk_times', 'Times that suit you', 'many', ['Early morning', 'Daytime', 'Evening', 'Weekends']],
      ['talk_quiet', 'Times never to call', 'text', null, 'For example: not before 8 AM, or never on Sunday mornings.'],
      ['talk_showing_news', 'News of each showing', 'one', ['As it happens', 'A summary each evening', 'The Friday letter is enough']],
      ['talk_feedback', 'Buyers’ agents’ feedback', 'one', ['Every comment, word for word', 'A short summary', 'Only what matters for price or presentation']],
      ['talk_copy', 'Anyone we should copy on updates', 'text', null, 'A spouse, a co-owner, your attorney or adviser. Say how they like to be reached.'],
    ],
  },
  {
    id: 'decide', title: 'Who decides',
    dek: 'Who signs and who weighs in, so every document and every offer reaches the right people at once.',
    q: [
      ['dec_owners', 'Everyone on the title', 'text', null, 'As the names appear on the deed, including a trust or an estate.'],
      ['dec_signers', 'Who signs the listing documents and the contract', 'text'],
      ['dec_form', 'The house is held', 'one', ['In our own names', 'In a trust', 'By an estate', 'By a company', 'Not sure']],
      ['dec_advisers', 'Advisers in the decision', 'many', ['Attorney', 'Financial adviser', 'Accountant', 'Family member', 'None']],
      ['dec_attorney', 'Your real estate attorney, if you have one', 'text', null, 'If not, Patrick will suggest three.'],
      ['dec_away', 'Dates any signer is away or hard to reach', 'long'],
    ],
  },
  {
    id: 'move', title: 'Your move',
    dek: 'Where you are going and when, so the sale is timed around your next home and not the other way round.',
    q: [
      ['move_why', 'What is prompting the move', 'one', ['A new home here', 'Leaving the area', 'More space', 'Less space', 'Work', 'Family', 'Investment', 'Prefer not to say']],
      ['move_where', 'Where you are moving', 'text', null, 'A town, a state or a country. It helps us time everything and introduce you to an agent we trust there.'],
      ['move_buying', 'Your next home', 'one', ['Already bought', 'Need to buy: help me here', 'Need to buy elsewhere: introduce an agent', 'Renting', 'Not decided']],
      ['move_order', 'Selling and buying', 'one', ['Sell first', 'Buy first', 'At the same time', 'Not sure yet']],
      ['move_ideal', 'Ideal closing date', 'date'],
      ['move_earliest', 'Earliest you could close', 'date'],
      ['move_latest', 'Latest you could close', 'date'],
      ['move_rentback', 'Would you need to stay on after closing (a rent-back)', 'one', ['No', 'Perhaps a few weeks', 'Yes, about a month', 'Yes, longer']],
      ['move_fixed', 'Dates that cannot move', 'long', null, 'A school year, a job start, a lease ending, a trip.'],
      ['move_help', 'Help you would like with the move', 'many', ['Movers', 'Storage', 'Estate sale or consignment', 'Donation pick-up', 'Cleaning after we leave', 'Shipping a car', 'None']],
    ],
  },
  {
    id: 'show', title: 'Showings at your house', use: 'showings',
    dek: 'How buyers see your home. Patrick sets these in ShowingTime, so every request already fits them.',
    q: [
      ['show_living', 'While the house is for sale', 'one', ['We live here', 'We are partly moved out', 'The house is empty']],
      ['show_notice', 'Notice you need before a showing', 'one', ['None', 'One hour', 'Two hours', 'Four hours', 'The day before']],
      ['show_confirm', 'Showings need', 'one', ['My confirmation each time', 'No confirmation within my hours']],
      ['show_days', 'Days showings may happen', 'many', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']],
      ['show_hours', 'Hours showings may happen', 'text', null, 'For example: 10 AM to 6 PM on weekdays, 11 AM to 4 PM on weekends.'],
      ['show_length', 'Longest showing', 'one', ['30 minutes', '45 minutes', 'One hour', 'Longer for second showings']],
      ['show_home', 'During a showing, you would rather', 'one', ['Be out of the house', 'Stay in one room', 'Be home: we have no choice']],
      ['show_pets', 'Pets in the house', 'text', null, 'Who they are and the plan for showings: out with you, crated, or with a sitter.'],
      ['show_alarm', 'An alarm system', 'one', ['Yes: I will set showing instructions with Patrick', 'Yes: off during the listing', 'No alarm']],
      ['show_cameras', 'Cameras inside the house', 'one', ['None', 'Video only', 'Video and sound', 'Not sure']],
      ['show_offlimits', 'Rooms or areas not to show', 'text'],
      ['show_notes', 'Anything a buyer’s agent should know', 'long', null, 'Shoes off, a dog in the yard, the side door sticks, where to park.'],
    ],
  },
  {
    id: 'open', title: 'Open houses and marketing',
    dek: 'How public you would like the sale to be.',
    q: [
      ['open_public', 'Public open houses', 'one', ['Yes', 'Yes, but not the first weekend', 'No']],
      ['open_broker', 'An open house for hand-picked agents first', 'one', ['Yes', 'No']],
      ['open_days', 'Open-house days that suit you', 'many', ['Saturday', 'Sunday', 'A weekday evening']],
      ['mkt_sign', 'A sign in the yard', 'one', ['Yes', 'No', 'Not until the house is live']],
      ['mkt_privacy', 'Privacy', 'one', ['Market it as widely as possible', 'Keep it quiet: no social media', 'Private: by invitation only']],
      ['mkt_neighbors', 'A note to the neighbors before launch', 'one', ['Yes', 'No']],
      ['mkt_story', 'What you love most about the house', 'long', null, 'In your words. It often becomes the first line of the listing.'],
    ],
  },
  {
    id: 'ready', title: 'Getting ready',
    dek: 'What stays, what goes, and how much preparation you are open to.',
    q: [
      ['prep_staging', 'Staging', 'one', ['Yes, full staging', 'Help with our own furniture', 'No staging']],
      ['prep_repairs', 'Repairs and refreshes before listing', 'one', ['Do what pays back', 'Only what is needed', 'Sell as it is']],
      ['prep_inspection', 'A pre-listing inspection', 'one', ['Yes', 'No', 'Talk to me about it']],
      ['prep_exclusions', 'Things that do not stay with the house', 'long', null, 'A chandelier, the dining-room mirror, the garage fridge, a swing set.'],
      ['prep_inclusions', 'Things you would leave or sell to the buyer', 'long', null, 'Furniture, rugs, a playset, the pool table.'],
      ['prep_known', 'Anything you know needs attention', 'long', null, 'Better said now than found at inspection. It also guides your disclosures.'],
      ['prep_payoff', 'A mortgage or line of credit to pay off at closing', 'one', ['Yes', 'No', 'Not sure']],
      ['prep_hoa', 'An association or shared maintenance', 'one', ['Yes', 'No']],
    ],
  },
  {
    id: 'else', title: 'Anything else',
    dek: '',
    q: [
      ['else_worries', 'What worries you most about selling', 'long'],
      ['else_success', 'What a great outcome looks like to you', 'long'],
      ['else_notes', 'Anything else Patrick should know', 'long'],
    ],
  },
];

const TYPES = new Set(['one', 'many', 'text', 'long', 'date', 'yesno']);
export const INTAKE_Q = new Map();
for (const s of INTAKE) for (const [k, label, type, opts, help] of s.q) {
  if (!TYPES.has(type)) throw new Error('intake type ' + type);
  INTAKE_Q.set(k, { k, label, type, opts: opts || null, help: help || null, sec: s.id });
}

// Is v an acceptable answer to question k? Returns the value to store, '' to clear, or null when it is not.
export function intakeValue(k, v) {
  const q = INTAKE_Q.get(k);
  if (!q) return null;
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if (!s) return '';
  if (q.type === 'one') return q.opts.includes(s) ? s : null;
  if (q.type === 'many') { const xs = s.split(' · '); return xs.every((x) => q.opts.includes(x)) && new Set(xs).size === xs.length ? q.opts.filter((o) => xs.includes(o)).join(' · ') : null; }
  if (q.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  if (q.type === 'yesno') return s === 'Yes' || s === 'No' ? s : null;
  return s.length <= (q.type === 'long' ? 1500 : 300) ? s : null;
}
