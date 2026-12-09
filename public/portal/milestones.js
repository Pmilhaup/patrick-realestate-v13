// The listing's milestones, as the client's Timeline tab shows them, mapped to the Client Lifecycle SOP (v5, with
// amendments to A-007). Shared by the page (public/portal/tab-sop.js) and the server, which checks Patrick's edits
// against these keys. No client data in this file.
//
// Each: [key, phase, label, what happens, anchor, offset in days, SOP step, fact]
//   anchor: when the milestone falls. 'S' the listing agreement, 'L' the list date, 'contract', 'closing' (scheduled),
//           'offer' (the first offer), 'meeting', 'R' (the photo-ready day) or null. A date comes from Patrick's entry
//           on the milestone first, then the SOP case's own record (the morning snapshot's 'sop' key), then the anchor.
//   fact:   true when the date itself is the event (signing, going live, the contract, closing): it is done once the
//           date has passed. Other milestones are done only when Patrick or the SOP record says so.
export const PHASES = [
  ['before', 'Before the listing'],
  ['market', 'On the market'],
  ['contract', 'Under contract'],
  ['after', 'After closing'],
];

export const MILESTONES = [
  ['meeting', 'before', 'First meeting at the house', 'We toured the house together, then talked through your goals, your timing and how the home would be marketed.', 'meeting', 0, '3.07', false],
  ['prep_plan', 'before', 'Preparation walk-through', 'Our preparation lead walks the house with you and writes the plan: what to repair, store, stage and refresh.', 'meeting', 7, '3.10', false],
  ['plan', 'before', 'The plan meeting', 'Your net sheet, the preparation plan, the timeline and the marketing plan, together; and the price review we agree in writing.', 'meeting', 14, '3.11', false],
  ['signed', 'before', 'Listing agreement signed', 'The day the listing agreement was signed. Everything after this is on the calendar we sent you.', 'S', 0, '4.01', true],
  ['calendar', 'before', 'Launch calendar sent', 'Preparation dates, the photo-ready day, photography, launch day and the two open houses, in one calendar.', 'S', 1, '4.02', false],
  ['title', 'before', 'Title report ordered and read', 'We order the title report early, so nothing in the record surprises a buyer later.', null, null, '4.03', false],
  ['prep', 'before', 'Preparation carried out', 'The plan, done: repairs, storage, staging and the last details before the camera.', 'R', 0, '4.04', false],
  ['photos', 'before', 'Photography, film and floor plans', 'The photographs, the film, the drone and the floor plans. They appear on your Media tab once approved.', 'R', 3, '4.05', false],
  ['price_check', 'before', 'Final price check', 'Two days before launch, the price is checked once more against new listings and new contracts.', 'L', -2, '4.07', false],
  ['live', 'market', 'Live on the market', 'Your home goes live on the MLS and, from there, on every site buyers use.', 'L', 0, '4.10', true],
  ['proofed', 'market', 'Listing proofed on every site', 'The day after launch every site is checked against the MLS record. The results are on your Listing tab.', 'L', 1, '4.11', false],
  ['brokers', 'market', 'Open house for hand-picked agents', 'The agents most likely to have your buyer, invited to see the house first.', 'L', 2, '4.12', false],
  ['reading', 'market', 'The 72-hour reading', 'The first three days tell us most: traffic, saves, showings and feedback. We review them with you.', 'L', 3, '5.01', false],
  ['public_open', 'market', 'Public open house', 'The first public open house.', 'L', 4, '4.13', false],
  ['first_offer', 'market', 'First offer', 'The first offer to arrive. Every offer appears on your Offers tab, its terms laid out and compared.', 'offer', 0, '5.04A', true],
  ['review', 'market', 'Positioning review', 'If there is no offer after ten showings or thirty days, we review price, presentation and exposure, as agreed at the start.', 'L', 30, '5.05', false],
  ['contract', 'contract', 'Under contract', 'The contract is signed by both sides. The dates that follow come from it.', 'contract', 0, '6.01', true],
  ['deposit', 'contract', 'Buyer’s deposit confirmed', 'The earnest money is confirmed against the contract.', 'contract', 2, '6.03', false],
  ['attorney', 'contract', 'Attorney review complete', 'Both attorneys have reviewed the contract and any changes are agreed.', 'contract', 5, '6.02', false],
  ['inspection', 'contract', 'Inspection complete', 'The buyer’s inspection, and any request that follows it.', 'contract', 7, '6.02', false],
  ['mortgage', 'contract', 'Mortgage commitment', 'The buyer’s lender commits to the loan.', 'contract', 30, '6.02', false],
  ['home_book', 'contract', 'Home Book started', 'Three weeks before closing we start the Home Book. You fill in what only you know, on your Home tab.', 'closing', -21, '6.05B', false],
  ['walkthrough', 'contract', 'Final walkthrough', 'The buyer walks the house one last time. We finish the Home Book together the same day.', 'closing', -1, '6.08', false],
  ['closing', 'contract', 'Closing', 'The sale closes and the keys change hands.', 'closing', 0, '7.01', true],
  ['keys', 'after', 'Home Book and keys handed over', 'The Home Book goes to the buyer with the keys: what you know about the house, kept for its next owner.', 'closing', 0, '7.01A', false],
  ['day_one', 'after', 'Day-one check-in', 'We make sure the keys, the codes and the utilities all work, and fix anything the same day.', 'closing', 1, '7.02B', false],
  ['settling', 'after', 'Settling in', 'Three weeks on: is anything not working yet? We send someone we trust.', 'closing', 21, '7.05A', false],
  ['anniversary', 'after', 'First anniversary value review', 'A year after closing, what your old house and your new one are worth.', 'closing', 365, '8.05', false],
];

export const MILESTONE_KEYS = new Set(MILESTONES.map((m) => m[0]));
