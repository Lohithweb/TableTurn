import { PrismaClient } from "@prisma/client";
import type { NormalizedBasePrepRow, NormalizedMenuRow } from "./types";

export interface MenuLoadPersistResult {
  preservedWarnings: string[];
}

export interface MenuLoadPersistenceAdapter {
  persist(
    companyId: string,
    rows: NormalizedMenuRow[],
    basePreps?: NormalizedBasePrepRow[],
  ): Promise<MenuLoadPersistResult | void>;
  disconnect(): Promise<void>;
}

/**
 * Idempotent, non-destructive Prisma persistence layer for PostgreSQL.
 * Preserves existing client records (shared_base_preparations, brands,
 * menu_dishes, and kitchen_dish_availability) by using insert-only
 * upserts (`update: {}`) and reporting differences as warnings instead
 * of overwriting approved or live data without explicit client approval.
 */
export function createPrismaMenuLoader(
  prisma: PrismaClient = new PrismaClient(),
): MenuLoadPersistenceAdapter {
  return {
    async persist(
      companyId: string,
      rows: NormalizedMenuRow[],
      basePreps: NormalizedBasePrepRow[] = [],
    ): Promise<MenuLoadPersistResult> {
      const preservedWarnings: string[] = [];
      if (rows.length === 0 && basePreps.length === 0) {
        return { preservedWarnings };
      }

      await prisma.$transaction(async (tx) => {
        const company = await tx.companies.findUnique({
          where: { id: companyId },
          select: { id: true },
        });
        if (!company) {
          throw new Error(
            `Company '${companyId}' not found. Run database setup/seed before loading menu rows.`,
          );
        }

        const kitchenIds = Array.from(
          new Set(rows.flatMap((r) => r.availability.map((a) => a.kitchenId))),
        );
        if (kitchenIds.length > 0) {
          const existingKitchens = await tx.kitchens.findMany({
            where: { company_id: companyId, id: { in: kitchenIds } },
            select: { id: true },
          });
          const kitchenSet = new Set(existingKitchens.map((k) => k.id));
          const missingKitchens = kitchenIds.filter((id) => !kitchenSet.has(id));
          if (missingKitchens.length > 0) {
            throw new Error(
              `Kitchen(s) not found for company '${companyId}': ${missingKitchens.join(", ")}.`,
            );
          }
        }

        const basePrepIdCache = new Map<string, string>();
        const ensureBasePrep = async (
          base: NormalizedBasePrepRow,
          checkDrift: boolean,
        ): Promise<string> => {
          const cached = basePrepIdCache.get(base.code);
          if (cached) return cached;

          const existing = await tx.shared_base_preparations.findUnique({
            where: {
              company_id_code: {
                company_id: companyId,
                code: base.code,
              },
            },
            select: { id: true, name: true, unit: true, notes: true, is_active: true },
          });

          if (existing) {
            if (checkDrift) {
              const diffs: string[] = [];
              if (existing.name !== base.name) diffs.push("name");
              if (existing.unit !== base.unit) diffs.push("unit");
              if ((existing.notes ?? null) !== (base.notes ?? null)) diffs.push("notes");
              if (diffs.length > 0) {
                preservedWarnings.push(
                  `Preserved existing BasePrep '${base.code}' (differs in: ${diffs.join(", ")}).`,
                );
              }
            }
            basePrepIdCache.set(base.code, existing.id);
            return existing.id;
          }

          const created = await tx.shared_base_preparations.create({
            data: {
              id: base.id,
              company_id: companyId,
              code: base.code,
              name: base.name,
              unit: base.unit,
              notes: base.notes,
              is_active: true,
            },
            select: { id: true },
          });
          basePrepIdCache.set(base.code, created.id);
          return created.id;
        };

        for (const base of basePreps) {
          await ensureBasePrep(base, true);
        }

        const brandIdCache = new Map<string, string>();
        for (const row of rows) {
          let brandId = brandIdCache.get(row.brandName.toLowerCase());
          if (!brandId) {
            const existingByName = await tx.brands.findUnique({
              where: {
                company_id_name: {
                  company_id: companyId,
                  name: row.brandName,
                },
              },
              select: { id: true, is_active: true },
            });
            if (existingByName) {
              if (!existingByName.is_active) {
                preservedWarnings.push(
                  `Preserved inactive brand '${row.brandName}' without reactivating.`,
                );
              }
              brandId = existingByName.id;
            } else {
              const brand = await tx.brands.upsert({
                where: {
                  company_id_code: {
                    company_id: companyId,
                    code: row.brandCode,
                  },
                },
                create: {
                  id: row.brandId,
                  company_id: companyId,
                  code: row.brandCode,
                  name: row.brandName,
                  is_active: true,
                },
                update: {},
                select: { id: true, is_active: true },
              });
              if (!brand.is_active) {
                preservedWarnings.push(
                  `Preserved inactive brand code '${row.brandCode}' without reactivating.`,
                );
              }
              brandId = brand.id;
            }
            brandIdCache.set(row.brandName.toLowerCase(), brandId);
          }

          const existingDish = await tx.menu_dishes.findUnique({
            where: {
              company_id_brand_id_name: {
                company_id: companyId,
                brand_id: brandId,
                name: row.name,
              },
            },
            select: {
              id: true,
              sku: true,
              unit_price: true,
              app_price: true,
              prep_time: true,
            },
          });

          let dishId: string;
          if (existingDish) {
            const diffs: string[] = [];
            if ((existingDish.sku ?? null) !== (row.sku ?? null)) diffs.push("sku");
            if (existingDish.unit_price !== row.pricePaise) diffs.push("unit_price");
            if ((existingDish.app_price ?? null) !== (row.appPricePaise ?? null)) {
              diffs.push("app_price");
            }
            if ((existingDish.prep_time ?? null) !== (row.prepTime ?? null)) {
              diffs.push("prep_time");
            }
            if (diffs.length > 0) {
              preservedWarnings.push(
                `Preserved existing dish '${row.brandName} / ${row.name}' (differs in: ${diffs.join(", ")}).`,
              );
            }
            dishId = existingDish.id;
          } else {
            const createdDish = await tx.menu_dishes.create({
              data: {
                id: row.dishId,
                company_id: companyId,
                brand_id: brandId,
                sku: row.sku,
                name: row.name,
                description: row.description,
                unit_price: row.pricePaise,
                app_price: row.appPricePaise,
                prep_time: row.prepTime,
                currency_code: "INR",
                is_active: true,
              },
              select: { id: true },
            });
            dishId = createdDish.id;
          }

          for (const base of row.basePreps) {
            const baseId = await ensureBasePrep(base, false);

            await tx.dish_base_preparations.upsert({
              where: {
                dish_id_base_preparation_id: {
                  dish_id: dishId,
                  base_preparation_id: baseId,
                },
              },
              create: {
                dish_id: dishId,
                base_preparation_id: baseId,
                company_id: companyId,
              },
              update: {},
            });
          }

          for (const avail of row.availability) {
            await tx.kitchen_dish_availability.upsert({
              where: {
                kitchen_id_dish_id: {
                  kitchen_id: avail.kitchenId,
                  dish_id: dishId,
                },
              },
              create: {
                id: `kda-${avail.kitchenId.toLowerCase()}-${dishId}`,
                company_id: companyId,
                kitchen_id: avail.kitchenId,
                dish_id: dishId,
                is_available: avail.available,
                unavailable_reason: avail.unavailableReason,
              },
              update: {},
            });
          }
        }
      });

      return { preservedWarnings };
    },

    async disconnect(): Promise<void> {
      await prisma.$disconnect();
    },
  };
}
