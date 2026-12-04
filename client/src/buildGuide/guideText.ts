import type { GuidePhase } from './types'

/** The trade-by-trade playbook. Numbers are filled in per model by guide.ts. */
export const PHASE_GUIDE: GuidePhase[] = [
  {
    id: 'before',
    label: 'Before you build',
    who: 'You (owner-manager)',
    tasks: [
      {
        text: 'Confirm your land documents and get the building permit for your area before anything else.',
        trade: 'you',
      },
      {
        text: 'Set out the walls from the coordinates in the setting-out table using pegs and string lines.',
        trade: 'you + 2 labourers',
      },
      { text: 'Check both diagonals of the setting out are equal; adjust until they match within 20 mm.' },
      { text: 'Agree the water source and a storage drum on site before the first concrete day.' },
      {
        text: 'Buy cement in the quantities the budget shows but store it off the ground, under cover, and use oldest first.',
      },
    ],
    checks: ['Pegs match the plan coordinates', 'Diagonals equal', 'Permit displayed on site'],
    safety: ['Keep children away from open trenches', 'Do not store cement where rain can reach it'],
  },
  {
    id: 'substructure',
    label: 'Foundations and ground slab',
    who: 'Mason + labourers (with a digger if the budget allows)',
    tasks: [
      {
        text: 'Dig the trenches to the widths and depths in the foundation table; keep trench sides vertical.',
        trade: 'labourers',
      },
      { text: 'Blind the trench bottom with a thin layer of weak concrete before fixing the reinforcement.' },
      {
        text: 'Fix footing bars on spacers so the steel sits in the concrete, not on the soil.',
        trade: 'steel fixer',
      },
      {
        text: 'Cast footings in one continuous pour per wall run; cure by wetting for at least 3 days.',
        trade: 'mason',
      },
      { text: 'Build the foundation blockwork to ground level, then fill and compact hardcore in layers.' },
      { text: 'Lay the damp-proof membrane, anti-termite treatment and the oversite slab.' },
    ],
    checks: [
      'Trench bottoms are firm and at the same level',
      'Steel has 50 mm of cover before concreting',
      'Foundation walls are level before the slab',
    ],
    safety: ['Shore or slope trench sides deeper than 1 m', 'Never work alone inside a deep trench'],
    verify:
      'The footing sizes in this guide are rule of thumb. Have a structural engineer confirm them for your soil.',
  },
  {
    id: 'superstructure',
    label: 'Walls, columns and ring beam',
    who: 'Masons (bricklayers) + labourers; carpenter for formwork',
    tasks: [
      {
        text: 'Set out wall thicknesses exactly as the wall table shows; 9-inch outside, 6-inch inside.',
        trade: 'mason',
      },
      {
        text: 'Build corners and wall ends first (ragwork), then fill between using a string line for every course.',
      },
      {
        text: 'Cast the columns and ring beam after the walls of each storey are up; vibrate the concrete.',
        trade: 'mason + carpenter',
      },
      {
        text: 'Build lintels over every opening using the lengths in the lintel table. Never bridge an opening with blocks alone.',
      },
      { text: 'Leave chases for electrical and plumbing pipes as you build; do not cut them afterwards.' },
      { text: 'Render (plaster) after the roof is on, or protect fresh render from rain and sun.' },
    ],
    checks: [
      'Walls plumb within 10 mm per storey',
      'Openings at the sizes in the openings schedule',
      'Ring beam is continuous over every wall',
    ],
    safety: ['Scaffold working platforms above 1.8 m', 'Hard hats when work is going on above'],
    verify: 'Column and ring-beam sizes here are rule of thumb for low-rise houses only.',
  },
  {
    id: 'roof',
    label: 'Roof structure and covering',
    who: 'Carpenter + roofers',
    tasks: [
      {
        text: 'Order trusses or cut rafters to the supplier’s span table for your roof span, not by eye.',
        trade: 'carpenter',
      },
      { text: 'Fix a wall plate level on top of the ring beam with anchor bolts or straps.' },
      { text: 'Erect trusses at even spacing, brace them temporarily, then fix purlins and battens.' },
      { text: 'Lay the underlay before the sheets or tiles; lap it correctly and dress it into the gutter.' },
      {
        text: 'Fix the covering with the fixings the manufacturer specifies; wind uplift is the usual failure.',
      },
      { text: 'Fit fascia, gutters and downpipes so water is carried away from the building.' },
    ],
    checks: ['Roof is water-tight before internal finishes start', 'Gutters fall towards the downpipes'],
    safety: ['Roof work needs harnesses or safe crawl boards', 'Never walk on unsupported sheets'],
  },
  {
    id: 'openings',
    label: 'Doors and windows',
    who: 'Carpenter (windows), carpenter or locksmith (doors)',
    tasks: [
      { text: 'Check every opening against the openings schedule before ordering. Measure, do not assume.' },
      { text: 'Fix window frames plumb and level, packed off the blockwork, then seal the perimeter.' },
      {
        text: 'Hang doors after plastering so the frame is not damaged; leave even margins around each leaf.',
      },
      { text: 'Fit locks and ironmongery last, and keep spare keys.' },
    ],
    checks: ['Windows open and close freely', 'No gaps around frames after sealing'],
    safety: ['Seal foam and adhesives need ventilation', 'Support the frame until the fixings hold'],
  },
  {
    id: 'services',
    label: 'Electrical and plumbing',
    who: 'Licensed electrician and plumber',
    tasks: [
      {
        text: 'Walk the room list with each tradesperson and mark every point on the walls before first fix.',
        trade: 'you + trades',
      },
      { text: 'First fix: run conduits and pipes inside walls and slabs before plastering or screeding.' },
      {
        text: 'Pressure-test water lines and inspect conduits before they are buried. Photograph everything.',
      },
      { text: 'Cast or fit the septic tank and soakaway away from the well or water source.' },
      { text: 'Second fix: sockets, switches, lights, WC, basins, showers and the kitchen sink.' },
    ],
    checks: [
      'Every buried pipe was tested before covering',
      'Earth leakage breaker fitted at the distribution board',
    ],
    safety: ['Only a licensed electrician may connect the supply', 'Keep plumbing and electrical runs apart'],
  },
  {
    id: 'finishes',
    label: 'Screed, tiles, ceiling and paint',
    who: 'Tilers, ceiling installer, painters',
    tasks: [
      { text: 'Screed floors level before tiling; let it cure before loading it.' },
      { text: 'Tile from the centre of each room outwards so cuts fall at the edges.' },
      { text: 'Install the suspended ceiling after first-fix services are complete and tested.' },
      { text: 'Paint in dry weather: one primer or sealer coat, then two finishing coats.' },
    ],
    checks: [
      'Water falls to the drains in wet rooms',
      'No hollow-sounding tiles',
      'Paint finish even under raking light',
    ],
    safety: ['Ventilate rooms while painting', 'Keep solvent-based products away from flames'],
  },
  {
    id: 'external',
    label: 'External works and drainage',
    who: 'Mason + labourers',
    tasks: [
      { text: 'Cast the apron around the walls so rainwater flows away from the building.' },
      { text: 'Build the boundary fence and gate piers plumb; brace them while the concrete cures.' },
      { text: 'Connect gutters to soakaways or the drain, never to the neighbour’s plot.' },
    ],
    checks: ['Ground around the building falls away from the walls'],
    safety: ['Locate buried pipes and cables before digging fence pits'],
  },
]
