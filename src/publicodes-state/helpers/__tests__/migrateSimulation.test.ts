import type {
  DottedName,
  ExtendedSituation,
} from '@incubateur-ademe/nosgestesclimat'
import type { Migration } from '@publicodes/tools/migration'
import type { Simulation } from '../../types'
import { migrateSimulation } from '../migrateSimulation'

const createSimulation = (
  overrides: Partial<Simulation> = {}
): Simulation => ({
  id: 'test-id',
  date: new Date(),
  situation: {},
  extendedSituation: {} as ExtendedSituation,
  foldedSteps: [],
  actionChoices: {},
  computedResults: {
    carbone: { bilan: 0, categories: {} as Record<DottedName, number> },
    eau: { bilan: 0, categories: {} as Record<DottedName, number> },
  },
  progression: 0,
  ...overrides,
})

describe('migrateSimulation', () => {
  describe('when the model has not changed', () => {
    it('should preserve situation and foldedSteps', () => {
      const simulation = createSimulation({
        situation: {
          'transport . voiture . km': 10000,
          'alimentation . régime': "'végétarien'",
        } as Record<DottedName, unknown>,
        foldedSteps: [
          'transport . voiture . km' as DottedName,
          'alimentation . régime' as DottedName,
        ],
      })

      const migrated = migrateSimulation(simulation, {
        keysToMigrate: {},
        valuesToMigrate: {},
      })

      expect(Object.keys(migrated.situation)).toEqual([
        'transport . voiture . km',
        'alimentation . régime',
      ])
      expect(migrated.foldedSteps).toEqual([
        'transport . voiture . km',
        'alimentation . régime',
      ])
    })
  })

  describe('when the model has renamed rules', () => {
    const migrationInstructions: Migration = {
      keysToMigrate: {
        'transport . voiture . km': 'transport . voiture . kilomètres',
      },
      valuesToMigrate: {},
    }

    it('should migrate situation keys to new names', () => {
      const simulation = createSimulation({
        situation: {
          'transport . voiture . km': 10000,
        } as Record<DottedName, unknown>,
        foldedSteps: ['transport . voiture . km' as DottedName],
      })

      const migrated = migrateSimulation(simulation, migrationInstructions)

      expect(migrated.situation).toHaveProperty(
        'transport . voiture . kilomètres'
      )
      expect(migrated.situation).not.toHaveProperty('transport . voiture . km')
    })

    it('should migrate foldedSteps to new names', () => {
      const simulation = createSimulation({
        situation: {
          'transport . voiture . km': 10000,
        } as Record<DottedName, unknown>,
        foldedSteps: ['transport . voiture . km' as DottedName],
      })

      const migrated = migrateSimulation(simulation, migrationInstructions)

      expect(migrated.foldedSteps).toContain(
        'transport . voiture . kilomètres'
      )
      expect(migrated.foldedSteps).not.toContain('transport . voiture . km')
    })
  })

  describe('when the model has removed rules (mapped to undefined in keysToMigrate)', () => {
    const migrationInstructions: Migration = {
      keysToMigrate: {
        'logement . ancien équipement': undefined as unknown as string,
      },
      valuesToMigrate: {},
    }

    // BUG: Rules explicitly marked as removed in keysToMigrate (mapped to undefined)
    // are NOT cleaned from the situation or foldedSteps.
    //
    // Impact: When a user has a saved simulation and the model removes a rule,
    // the stale value persists in the situation. The engine may use this stale
    // value to evaluate branches, causing dependent questions to silently
    // disappear from the form.
    //
    // User experience: "I resumed my old test after a model update.
    // Some questions were missing — topics were skipped."

    it('BUG: deleted rules persist in situation after migration', () => {
      const simulation = createSimulation({
        situation: {
          'logement . ancien équipement': "'oui'",
          'alimentation . régime': "'végétarien'",
        } as Record<DottedName, unknown>,
        foldedSteps: [
          'logement . ancien équipement' as DottedName,
          'alimentation . régime' as DottedName,
        ],
      })

      const migrated = migrateSimulation(simulation, migrationInstructions)

      // Current behaviour: stale key remains (this is the bug)
      expect(migrated.situation).toHaveProperty(
        'logement . ancien équipement'
      )

      // Expected behaviour after fix:
      // expect(migrated.situation).not.toHaveProperty('logement . ancien équipement')
      expect(migrated.situation).toHaveProperty('alimentation . régime')
    })

    it('BUG: deleted rules persist in foldedSteps after migration', () => {
      const simulation = createSimulation({
        situation: {
          'logement . ancien équipement': "'oui'",
          'alimentation . régime': "'végétarien'",
        } as Record<DottedName, unknown>,
        foldedSteps: [
          'logement . ancien équipement' as DottedName,
          'alimentation . régime' as DottedName,
        ],
      })

      const migrated = migrateSimulation(simulation, migrationInstructions)

      // Current behaviour: stale foldedStep remains (this is the bug)
      expect(migrated.foldedSteps).toContain('logement . ancien équipement')

      // Expected behaviour after fix:
      // expect(migrated.foldedSteps).not.toContain('logement . ancien équipement')
      expect(migrated.foldedSteps).toContain('alimentation . régime')
    })
  })

  describe('when the model has restructured rules (not listed in migration)', () => {
    // This is a broader version of the bug: rules that were removed or
    // restructured without being listed in keysToMigrate at all.
    // The migration has no knowledge of these changes, so stale data persists.
    const migrationInstructions: Migration = {
      keysToMigrate: {},
      valuesToMigrate: {},
    }

    it('BUG: stale situation keys from unlisted restructured rules persist', () => {
      const simulation = createSimulation({
        situation: {
          'divers . obsolete question': "'some value'",
          'alimentation . régime': "'végétarien'",
        } as Record<DottedName, unknown>,
        foldedSteps: [
          'divers . obsolete question' as DottedName,
          'alimentation . régime' as DottedName,
        ],
      })

      const migrated = migrateSimulation(simulation, migrationInstructions)

      // Current behaviour: stale key persists (no migration instruction exists)
      expect(migrated.situation).toHaveProperty('divers . obsolete question')

      // This case cannot be fixed in migrateSimulation alone — it requires
      // validation against the current model's rule set, which happens
      // downstream in the engine. However, the engine silently ignores
      // unknown keys rather than removing them, so the stale values can
      // still influence evaluation of parent rules.
    })
  })
})
