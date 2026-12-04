import { z } from 'zod'
/**
 * The room vocabulary the interpreter may report. The sports values stay because a painted court
 * boundary is a real floor; the residential and civic values let a house read as a house instead of
 * an anonymous box.
 */
export const roomCategories = [
  // Residential
  'living-room',
  'kitchen',
  'dining-room',
  'bedroom',
  'bathroom',
  'hallway',
  'closet',
  'garage',
  'utility-room',
  'laundry',
  'pantry',
  'study',
  'balcony',
  'terrace',
  'porch',
  'stairwell',
  // Civic and commercial
  'office',
  'meeting-room',
  'reception',
  'classroom',
  'library',
  'lobby',
  'retail',
  'cafe',
  'workshop',
  'restroom',
  'changing-room',
  'server-room',
  // Sports floors
  'basketball-court',
  'football-pitch',
  'table-tennis-hall',
  'badminton-court',
  'swimming-pool',
  'gymnasium',
  'tennis-court',
] as const
export const roomCategory = z.enum(roomCategories)
export type RoomCategory = z.infer<typeof roomCategory>
/** A residential room needs its own finish vocabulary; the sports floors keep their timber court. */
export const residentialRooms = new Set<RoomCategory>([
  'living-room',
  'kitchen',
  'dining-room',
  'bedroom',
  'bathroom',
  'hallway',
  'closet',
  'utility-room',
  'laundry',
  'pantry',
  'study',
  'stairwell',
])
