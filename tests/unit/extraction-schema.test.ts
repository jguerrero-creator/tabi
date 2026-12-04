import { test } from 'node:test'
import assert from 'node:assert'
import { EXTRACT_TOOL, ExtractedReservationSchema } from '../../api/_lib/extraction.ts'

// TABI-265/268 + the Meal ticket's step 7. api/_lib/extraction.ts deliberately keeps two
// independent enum lists for every classified field: a zod runtime schema (re-validates
// Claude's response) and a JSON schema (sent to Claude as the forced tool's input_schema).
// They have no shared source — exactly why they can silently drift apart. This test is the
// guard: every classified field's zod enum must equal its tool-schema enum, byte for byte.

function zodNullableEnumOptions(field: unknown): string[] {
  // z.enum([...]).nullable() — unwrap once past ZodNullable to the ZodEnum.
  return (field as { unwrap: () => { options: string[] } }).unwrap().options
}

function zodNullableOptionalDefaultEnumOptions(field: unknown): string[] {
  // z.enum([...]).nullable().optional().default(null) — peel ZodDefault, then ZodOptional,
  // then ZodNullable, to reach the ZodEnum.
  return (
    field as { removeDefault: () => { unwrap: () => { unwrap: () => { options: string[] } } } }
  )
    .removeDefault()
    .unwrap()
    .unwrap().options
}

function zodOptionalDefaultEnumOptions(field: unknown): string[] {
  // z.enum([...]).optional().default('unknown') — peel ZodDefault, then ZodOptional.
  return (field as { removeDefault: () => { unwrap: () => { options: string[] } } }).removeDefault().unwrap().options
}

function toolEnumOptions(property: unknown): string[] {
  const prop = property as { anyOf?: Array<{ enum?: string[] }>; enum?: string[] }
  if (prop.enum) return prop.enum
  const withEnum = prop.anyOf?.find((branch) => branch.enum)
  if (!withEnum?.enum) throw new Error('No enum found in tool schema property')
  return withEnum.enum
}

const toolProperties = EXTRACT_TOOL.input_schema.properties as Record<string, unknown>

test('drift guard: type enum is identical between the zod schema and the tool schema', () => {
  assert.deepEqual(zodNullableEnumOptions(ExtractedReservationSchema.shape.type), toolEnumOptions(toolProperties.type))
})

test('drift guard: staySubtype enum is identical between the zod schema and the tool schema', () => {
  assert.deepEqual(
    zodNullableEnumOptions(ExtractedReservationSchema.shape.staySubtype),
    toolEnumOptions(toolProperties.staySubtype),
  )
})

test('drift guard: transportSubtype enum is identical between the zod schema and the tool schema', () => {
  assert.deepEqual(
    zodNullableEnumOptions(ExtractedReservationSchema.shape.transportSubtype),
    toolEnumOptions(toolProperties.transportSubtype),
  )
})

test('drift guard: transportMode enum is identical between the zod schema and the tool schema', () => {
  assert.deepEqual(
    zodNullableEnumOptions(ExtractedReservationSchema.shape.transportMode),
    toolEnumOptions(toolProperties.transportMode),
  )
})

test('drift guard: priceBasis enum is identical between the zod schema and the tool schema', () => {
  assert.deepEqual(
    zodNullableOptionalDefaultEnumOptions(ExtractedReservationSchema.shape.priceBasis),
    toolEnumOptions(toolProperties.priceBasis),
  )
})

test('drift guard: paymentStatus enum is identical between the zod schema and the tool schema', () => {
  assert.deepEqual(
    zodOptionalDefaultEnumOptions(ExtractedReservationSchema.shape.paymentStatus),
    toolEnumOptions(toolProperties.paymentStatus),
  )
})

test('the Meal type is present in both lists (the Meal ticket step 7 + TABI-265/268, one pass)', () => {
  assert.ok(zodNullableEnumOptions(ExtractedReservationSchema.shape.type).includes('meal'))
  assert.ok(toolEnumOptions(toolProperties.type).includes('meal'))
})

test('every classified property the tool can return is required in the strict tool schema (forced to appear even as null/default)', () => {
  const required = EXTRACT_TOOL.input_schema.required
  for (const key of ['type', 'price', 'priceBasis', 'priceQuantity', 'paymentStatus']) {
    assert.ok(required.includes(key), `${key} missing from the tool schema's required list`)
  }
})

test('backward compatibility: a response shaped like the pre-TABI-265/268 schema (missing the three new fields entirely) still parses, defaulting to "no signal"', () => {
  const legacyResponse = {
    type: 'activity',
    staySubtype: null,
    transportSubtype: null,
    transportMode: null,
    name: 'Old extraction',
    startAddress: null,
    endAddress: null,
    startDateTime: null,
    endDateTime: null,
    confirmationNumber: null,
    price: { amount: 42, currency: 'EUR' },
    // priceBasis, priceQuantity, paymentStatus intentionally omitted entirely.
  }
  const parsed = ExtractedReservationSchema.safeParse(legacyResponse)
  assert.equal(parsed.success, true)
  if (!parsed.success) return
  assert.equal(parsed.data.priceBasis, null)
  assert.equal(parsed.data.priceQuantity, null)
  assert.equal(parsed.data.paymentStatus, 'unknown')
})

test('a full modern response with every new field set parses as-is', () => {
  const response = {
    type: 'meal',
    staySubtype: null,
    transportSubtype: null,
    transportMode: null,
    name: 'Dinner',
    startAddress: '123 Rue de la Paix',
    endAddress: null,
    startDateTime: '2027-01-02T19:00',
    endDateTime: null,
    confirmationNumber: 'ABC',
    price: { amount: 90, currency: 'EUR' },
    priceBasis: 'group',
    priceQuantity: 2,
    paymentStatus: 'to_pay',
  }
  const parsed = ExtractedReservationSchema.safeParse(response)
  assert.equal(parsed.success, true)
  if (!parsed.success) return
  assert.equal(parsed.data.type, 'meal')
  assert.equal(parsed.data.priceBasis, 'group')
  assert.equal(parsed.data.priceQuantity, 2)
  assert.equal(parsed.data.paymentStatus, 'to_pay')
})
