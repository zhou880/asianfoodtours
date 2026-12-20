import assert from 'node:assert/strict'
import { mapBeliCuisines } from '../lib/beli/cuisine-mapper'
import { mapBeliLocation } from '../lib/beli/location-mapper'
import { matchBeliCandidates, distanceMeters, generateRestaurantSlug } from '../lib/beli/dedupe'
import { optimizeImageBuffer } from '../lib/image-optimization'
import { Cuisine, Location } from '../types/restaurant'
import { BeliNormalizedEntry } from '../lib/beli/types'

let passed = 0
async function test(name: string, fn: () => void | Promise<void>) {
  await fn()
  passed++
  console.log(`  ✓ ${name}`)
}

async function run() {
  console.log('Running Beli mapper, dedupe, and image optimization tests...\n')

  // 1. Cuisine Mapper Tests
  await test('maps Japanese sub-cuisines (Ramen, Sushi, Izakaya)', () => {
    const res = mapBeliCuisines(['Ramen', 'Izakaya'])
    assert.equal(res.isAsian, true)
    assert.deepEqual(res.mappedCuisines, [Cuisine.JAPANESE])
  })

  await test('maps Chinese regional & dim sum tags', () => {
    const res = mapBeliCuisines(['Sichuan', 'Dim Sum', 'Hot Pot'])
    assert.equal(res.isAsian, true)
    assert.deepEqual(res.mappedCuisines, [Cuisine.CHINESE])
  })

  await test('maps newly expanded Asian cuisines (Malaysian, Indonesian, Singaporean, Asian Fusion)', () => {
    assert.deepEqual(mapBeliCuisines(['Malaysian']).mappedCuisines, [Cuisine.MALAYSIAN])
    assert.deepEqual(mapBeliCuisines(['Indonesian']).mappedCuisines, [Cuisine.INDONESIAN])
    assert.deepEqual(mapBeliCuisines(['Singaporean']).mappedCuisines, [Cuisine.SINGAPOREAN])
    assert.deepEqual(mapBeliCuisines(['Asian Fusion']).mappedCuisines, [Cuisine.ASIAN_FUSION])
  })

  await test('excludes non-Asian cuisines cleanly (Italian, Pizza, Persian, Caucasian)', () => {
    assert.equal(mapBeliCuisines(['Italian', 'Pizza']).isAsian, false)
    assert.equal(mapBeliCuisines(['Persian']).isAsian, false)
    assert.equal(mapBeliCuisines(['Caucasian']).isAsian, false)
    assert.equal(mapBeliCuisines(['Mexican', 'Tacos']).isAsian, false)
  })

  await test('drops generic Asian Fusion when specific Asian cuisine is matched unless explicitly fusion', () => {
    const specific = mapBeliCuisines(['Asian', 'Vietnamese', 'Pho'])
    assert.deepEqual(specific.mappedCuisines, [Cuisine.VIETNAMESE])

    const explicitFusion = mapBeliCuisines(['Asian Fusion', 'Korean'])
    assert.equal(explicitFusion.mappedCuisines.includes(Cuisine.KOREAN), true)
    assert.equal(explicitFusion.mappedCuisines.includes(Cuisine.ASIAN_FUSION), true)
  })

  await test('falls back to strong dish keywords in restaurant name when Beli tags are empty', () => {
    const res = mapBeliCuisines([], 'Golden Pho House')
    assert.equal(res.isAsian, true)
    assert.deepEqual(res.mappedCuisines, [Cuisine.VIETNAMESE])
  })

  // 2. Location Mapper Tests
  await test('maps metro cities to existing Location enum values', () => {
    assert.deepEqual(mapBeliLocation({ city: 'San Francisco, CA' }), {
      location: Location.SAN_FRANCISCO,
      isMapped: true,
    })
    assert.deepEqual(mapBeliLocation({ city: 'Cupertino' }), {
      location: Location.BAY_AREA,
      isMapped: true,
    })
    assert.deepEqual(mapBeliLocation({ city: 'Flushing', borough: 'Queens' }), {
      location: Location.NEW_YORK,
      isMapped: true,
    })
    assert.deepEqual(mapBeliLocation({ city: 'Alhambra' }), {
      location: Location.LOS_ANGELES,
      isMapped: true,
    })
    assert.deepEqual(mapBeliLocation({ city: 'Fort Lee', state: 'NJ' }), {
      location: Location.NEW_JERSEY,
      isMapped: true,
    })
    assert.deepEqual(mapBeliLocation({ city: 'London', country: 'UK' }), {
      location: Location.LONDON,
      isMapped: true,
    })
  })

  await test('flags unmapped cities cleanly while preserving city name', () => {
    assert.deepEqual(mapBeliLocation({ city: 'Seattle, WA' }), {
      location: 'Seattle',
      isMapped: false,
    })
    assert.deepEqual(mapBeliLocation({ city: 'Tokyo', country: 'Japan' }), {
      location: 'Tokyo',
      isMapped: false,
    })
  })

  // 3. Dedupe Tests
  await test('matches linked by beli_id, possible duplicate by name+location or proximity, and new otherwise', () => {
    const existing = [
      {
        id: 'burma-love-sf',
        name: 'Burma Love',
        location: 'San Francisco',
        address: '211 Valencia St, San Francisco, CA',
        latitude: 37.7696,
        longitude: -122.4222,
        beli_id: null,
      },
      {
        id: 'ichiran-ny',
        name: 'Ichiran Ramen',
        location: 'New York',
        address: '132 W 31st St, New York, NY',
        latitude: 40.7484,
        longitude: -73.9901,
        beli_id: '1001',
      },
    ]

    const entries: BeliNormalizedEntry[] = [
      {
        beliId: '1001',
        businessId: 1001,
        name: 'Ichiran',
        score: 8.2,
        category: 'RES',
        rawCuisines: ['Ramen'],
        mappedCuisines: [Cuisine.JAPANESE],
        isAsian: true,
        city: 'New York',
        country: 'USA',
        mappedLocation: Location.NEW_YORK,
        isLocationMapped: true,
        address: '132 W 31st St, New York, NY',
        latitude: 40.7484,
        longitude: -73.9901,
        review: '',
        photos: [],
      },
      {
        beliId: '1002',
        businessId: 1002,
        name: 'Burma Love - Valencia',
        score: 8.8,
        category: 'RES',
        rawCuisines: ['Burmese'],
        mappedCuisines: [Cuisine.BURMESE],
        isAsian: true,
        city: 'San Francisco',
        country: 'USA',
        mappedLocation: Location.SAN_FRANCISCO,
        isLocationMapped: true,
        address: '211 Valencia St, San Francisco, CA',
        latitude: 37.7697,
        longitude: -122.4221,
        review: 'Tea leaf salad!',
        photos: [],
      },
      {
        beliId: '1003',
        businessId: 1003,
        name: 'Nari',
        score: 9.1,
        category: 'RES',
        rawCuisines: ['Thai'],
        mappedCuisines: [Cuisine.THAI],
        isAsian: true,
        city: 'San Francisco',
        country: 'USA',
        mappedLocation: Location.SAN_FRANCISCO,
        isLocationMapped: true,
        address: '1625 Post St, San Francisco, CA',
        latitude: 37.7856,
        longitude: -122.4285,
        review: '',
        photos: [],
      },
    ]

    const matched = matchBeliCandidates(entries, existing)
    assert.equal(matched[0].status, 'linked')
    assert.equal(matched[0].matchedRestaurantId, 'ichiran-ny')

    assert.equal(matched[1].status, 'possible_duplicate')
    assert.equal(matched[1].matchedRestaurantId, 'burma-love-sf')

    assert.equal(matched[2].status, 'new')
    assert.equal(distanceMeters(37.7696, -122.4222, 37.7697, -122.4221) < 50, true)
    assert.equal(generateRestaurantSlug('Bánh Mì & Phở!', 'San Francisco'), 'banh-mi-pho-san-francisco')
  })

  await test('avoids generic word false positives and catches Malaysia/Malaysian near-matches', () => {
    const existing = [
      {
        id: 'noodle-village',
        name: 'Noodle Village',
        location: 'New York',
        address: '21 Mott St, New York, NY',
        latitude: 40.7145,
        longitude: -73.9987,
        beli_id: null,
      },
      {
        id: 'penang-nj',
        name: 'Penang Malaysia & Thai Cuisine',
        location: 'New Jersey',
        address: '509 Old Post Rd, Edison, NJ',
        latitude: 40.518,
        longitude: -74.412,
        beli_id: null,
      },
    ]

    const entries: BeliNormalizedEntry[] = [
      {
        beliId: '2001',
        businessId: 2001,
        name: 'Four Four South Village',
        score: 7.5,
        category: 'RES',
        rawCuisines: ['Taiwanese'],
        mappedCuisines: [Cuisine.TAIWANESE],
        isAsian: true,
        city: 'New York',
        country: 'USA',
        mappedLocation: Location.NEW_YORK,
        isLocationMapped: true,
        address: '100 W 32nd St, New York, NY',
        review: '',
        photos: [],
      },
      {
        beliId: '2002',
        businessId: 2002,
        name: 'Penang Malaysian & Thai Cuisine',
        score: 7.6,
        category: 'RES',
        rawCuisines: ['Malaysian', 'Thai'],
        mappedCuisines: [Cuisine.MALAYSIAN, Cuisine.THAI],
        isAsian: true,
        city: 'Edison',
        country: 'USA',
        mappedLocation: Location.NEW_JERSEY,
        isLocationMapped: true,
        address: '509 Old Post Rd, Edison, NJ',
        review: '',
        photos: [],
      },
    ]

    const matched = matchBeliCandidates(entries, existing)
    assert.equal(matched[0].status, 'new')
    assert.equal(matched[1].status, 'possible_duplicate')
    assert.equal(matched[1].matchedRestaurantId, 'penang-nj')
  })

  // 4. Sharp image optimization test
  await test('optimizes a synthetic large image buffer into resized WebP', async () => {
    const sharp = (await import('sharp')).default
    const largePng = await sharp({
      create: {
        width: 2400,
        height: 1800,
        channels: 3,
        background: { r: 200, g: 65, b: 43 },
      },
    })
      .png()
      .toBuffer()

    const optimized = await optimizeImageBuffer(largePng)
    assert.equal(optimized.contentType, 'image/webp')
    assert.equal(optimized.extension, 'webp')
    assert.equal(optimized.width, 1600)
    assert.equal(optimized.height, 1200)
    assert.ok(optimized.buffer.length < largePng.length)
  })

  console.log(`\n✅ All ${passed} tests passed!`)
}

run().catch((err) => {
  console.error('❌ Test failed:', err)
  process.exit(1)
})
