import { PrismaClient } from "@prisma/client";
import type { NormalizedBasePrepRow, NormalizedMenuRow } from "./types";

export interface MenuLoadPersistenceAdapter {
  persist(
    companyId: string,
    rows: NormalizedMenuRow[],
    basePreps?: NormalizedBasePrepRow[],
  ): Promise<void>;
  disconnect(): Promise<void>;
}

/**
 * Idempotent Prisma persistence layer for PostgreSQL.
 * Persists BASE_PREPS first, then ALL_BRANDS dishes, links, and kitchen
 * availability using natural unique keys and deterministic IDs so running
 * the same menu file twice yields the exact same database rows.
 */
export function createPrismaMenuLoader(
  prisma: PrismaClient = new PrismaClient(),
): MenuLoadPersistenceAdapter {
  return {
    async persist(
      companyId: string,
      rows: NormalizedMenuRow[],
      basePreps: NormalizedBasePrepRow[] = [],
    ): Promise<void> {
      if (rows.length === 0 && basePreps.length === 0) {
        return;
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
          updateDetails: boolean,
        ): Promise<string> => {
          const cached = basePrepIdCache.get(base.code);
          if (cached) return cached;
          const upserted = await tx.shared_base_preparations.upsert({
            where: {
              company_id_code: {
                company_id: companyId,
                code: base.code,
              },
            },
            create: {
              id: base.id,
              company_id: companyId,
              code: base.code,
              name: base.name,
              unit: base.unit,
              notes: base.notes,
              is_active: true,
            },
            update: updateDetails
              ? {
                  name: base.name,
                  unit: base.unit,
                  notes: base.notes,
                  is_active: true,
                }
              : {
                  is_active: true,
                },
            select: { id: true },
          });
          basePrepIdCache.set(base.code, upserted.id);
          return upserted.id;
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
              select: { id: true },
            });
            if (existingByName) {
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
                update: {
                  is_active: true,
                },
                select: { id: true },
              });
              brandId = brand.id;
            }
            brandIdCache.set(row.brandName.toLowerCase(), brandId);
          }

          const dish = await tx.menu_dishes.upsert({
            where: {
              company_id_brand_id_name: {
                company_id: companyId,
                brand_id: brandId,
                name: row.name,
              },
            },
            create: {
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
            update: {
              sku: row.sku,
              description: row.description,
              unit_price: row.pricePaise,
              app_price: row.appPricePaise,
              prep_time: row.prepTime,
              currency_code: "INR",
              is_active: true,
            },
            select: { id: true },
          });

          for (const base of row.basePreps) {
            const baseId = await ensureBasePrep(base, false);

            await tx.dish_base_preparations.upsert({
              where: {
                dish_id_base_preparation_id: {
                  dish_id: dish.id,
                  base_preparation_id: baseId,
                },
              },
              create: {
                dish_id: dish.id,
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
                  dish_id: dish.id,
                },
              },
              create: {
                id: `kda-${avail.kitchenId.toLowerCase()}-${dish.id}`,
                company_id: companyId,
                kitchen_id: avail.kitchenId,
                dish_id: dish.id,
                is_available: avail.available,
                unavailable_reason: avail.unavailableReason,
              },
              update: {
                is_available: avail.available,
                unavailable_reason: avail.unavailableReason,
              },
            });
          }
        }
      });
    },

    async disconnect(): Promise<void> {
      await prisma.$disconnect();
    },
  };
}
