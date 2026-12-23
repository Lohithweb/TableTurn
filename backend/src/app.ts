import crypto from "node:crypto";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import {
  INITIAL_ORDER_STATUS,
  ORDER_SOURCES,
  isValidOrderSource,
  isValidQuantity,
  type OrderSource,
} from "./constants";
import type { DatabaseClient } from "./db";

class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type KitchenRow = {
  id: string;
  company_id: string;
  outlet_id: string;
  outlet_name: string;
  code: string;
  name: string;
  is_active: number;
};

type DishRow = {
  id: string;
  company_id: string;
  brand_id: string;
  brand_name: string;
  sku: string | null;
  name: string;
  description: string | null;
  unit_price: number;
  currency_code: string;
  is_active: number;
  is_available?: number | null;
  unavailable_reason?: string | null;
};

type BasePrepRow = {
  id: string;
  code: string;
  name: string;
  unit: string;
  portion_notes: string | null;
};

type OrderRow = {
  id: string;
  company_id: string;
  kitchen_id: string;
  kitchen_name: string;
  order_source: OrderSource;
  order_status: string;
  order_total: number;
  created_at: string;
  updated_at: string;
};

type OrderItemRow = {
  id: string;
  order_id: string;
  dish_id: string;
  dish_name: string;
  brand_id: string;
  brand_name: string;
  quantity: number;
  unit_price: number;
  item_subtotal: number;
  created_at: string;
  updated_at: string;
};

interface NormalizedItemInput {
  dishId: string;
  quantity: number;
}

function getParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

function getQueryString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return undefined;
}

function validateItemInputs(rawItems: unknown): NormalizedItemInput[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new HttpError(
      400,
      "INVALID_ITEMS",
      "At least one order item is required."
    );
  }

  const seenDishIds = new Set<string>();
  const normalized: NormalizedItemInput[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") {
      throw new HttpError(
        400,
        "INVALID_ITEM",
        "Each order item must be an object with dishId and quantity."
      );
    }

    const record = raw as Record<string, unknown>;
    const dishIdRaw = record.dishId ?? record.dish_id;
    const dishId = typeof dishIdRaw === "string" ? dishIdRaw.trim() : "";

    if (!dishId) {
      throw new HttpError(
        400,
        "INVALID_DISH_ID",
        "Each order item must include a valid non-empty dishId."
      );
    }

    if (seenDishIds.has(dishId)) {
      throw new HttpError(
        400,
        "DUPLICATE_DISH",
        `Duplicate dishId in request: ${dishId}.`
      );
    }
    seenDishIds.add(dishId);

    const quantity = record.quantity;
    if (!isValidQuantity(quantity)) {
      throw new HttpError(
        400,
        "INVALID_QUANTITY",
        `Quantity for dish ${dishId} must be a whole number between 1 and 99.`
      );
    }

    // Explicitly ignore any client-sent unit_price, unitPrice, price, pricePaise, or subtotal.
    normalized.push({ dishId, quantity });
  }

  return normalized;
}

function formatOrderResponse(db: DatabaseClient, orderId: string) {
  const order = db.get<OrderRow>(
    `SELECT
       o.id,
       o.company_id,
       o.kitchen_id,
       k.name AS kitchen_name,
       o.order_source,
       o.order_status,
       o.order_total,
       o.created_at,
       o.updated_at
     FROM orders o
     INNER JOIN kitchens k ON k.id = o.kitchen_id AND k.company_id = o.company_id
     WHERE o.id = ?`,
    [orderId]
  );

  if (!order) {
    return null;
  }

  const items = db.all<OrderItemRow>(
    `SELECT
       oi.id,
       oi.order_id,
       oi.dish_id,
       d.name AS dish_name,
       d.brand_id,
       b.name AS brand_name,
       oi.quantity,
       oi.unit_price,
       oi.item_subtotal,
       oi.created_at,
       oi.updated_at
     FROM order_items oi
     INNER JOIN menu_dishes d ON d.id = oi.dish_id
     INNER JOIN brands b ON b.id = d.brand_id
     WHERE oi.order_id = ?
     ORDER BY oi.created_at ASC, oi.id ASC`,
    [orderId]
  );

  return {
    orderId: order.id,
    id: order.id,
    companyId: order.company_id,
    kitchenId: order.kitchen_id,
    kitchenName: order.kitchen_name,
    source: order.order_source,
    orderSource: order.order_source,
    status: order.order_status,
    orderStatus: order.order_status,
    currencyCode: "INR",
    totalPaise: Number(order.order_total),
    orderTotal: Number(order.order_total),
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    items: items.map((item) => ({
      id: item.id,
      dishId: item.dish_id,
      name: item.dish_name,
      brandId: item.brand_id,
      brand: item.brand_name,
      quantity: Number(item.quantity),
      unitPricePaise: Number(item.unit_price),
      unitPrice: Number(item.unit_price),
      lineTotalPaise: Number(item.item_subtotal),
      itemSubtotal: Number(item.item_subtotal),
      createdAt: item.created_at,
      updatedAt: item.updated_at,
    })),
  };
}

export function createApp(db: DatabaseClient) {
  const app = express();

  const allowedOrigin = process.env.CORS_ORIGIN || "*";
  app.use(
    cors({
      origin: allowedOrigin === "*" ? true : allowedOrigin.split(","),
    })
  );
  app.use(express.json());

  app.get("/", (_req, res) => {
    res.send("TableTurn Backend is running");
  });

  app.get("/health", (_req, res) => {
    db.get("SELECT 1 AS ok");
    res.status(200).json({
      status: "success",
      message: "TableTurn API is healthy",
    });
  });

  app.get("/api/order-sources", (_req, res) => {
    res.status(200).json({
      orderSources: ORDER_SOURCES,
    });
  });

  app.get("/api/kitchens", (_req, res) => {
    const kitchens = db.all<KitchenRow>(
      `SELECT
         k.id,
         k.company_id,
         k.outlet_id,
         o.name AS outlet_name,
         k.code,
         k.name,
         k.is_active
       FROM kitchens k
       INNER JOIN outlets o ON o.id = k.outlet_id AND o.company_id = k.company_id
       WHERE k.is_active = TRUE AND o.is_active = TRUE
       ORDER BY k.name ASC`
    );

    res.status(200).json({
      kitchens: kitchens.map((k) => ({
        id: k.id,
        companyId: k.company_id,
        outletId: k.outlet_id,
        outletName: k.outlet_name,
        code: k.code,
        name: k.name,
      })),
    });
  });

  // Fetch available dishes by kitchen (pass ?includeUnavailable=true to inspect unavailable rows)
  app.get("/api/kitchens/:kitchenId/dishes", (req, res) => {
    const kitchenId = getParam(req.params.kitchenId).trim();
    const includeUnavailable = req.query.includeUnavailable === "true";

    const kitchen = db.get<KitchenRow>(
      `SELECT k.id, k.company_id, k.outlet_id, o.name AS outlet_name, k.code, k.name, k.is_active
       FROM kitchens k
       INNER JOIN outlets o ON o.id = k.outlet_id AND o.company_id = k.company_id
       WHERE k.id = ? AND k.is_active = TRUE AND o.is_active = TRUE`,
      [kitchenId]
    );

    if (!kitchen) {
      throw new HttpError(
        404,
        "KITCHEN_NOT_FOUND",
        `Kitchen not found or inactive: ${kitchenId}.`
      );
    }

    const availabilityFilter = includeUnavailable
      ? ""
      : "AND kda.is_available = TRUE";

    const rows = db.all<DishRow>(
      `SELECT
         d.id,
         d.company_id,
         d.brand_id,
         b.name AS brand_name,
         d.sku,
         d.name,
         d.description,
         d.unit_price,
         d.currency_code,
         d.is_active,
         kda.is_available,
         kda.unavailable_reason
       FROM menu_dishes d
       INNER JOIN brands b
         ON b.id = d.brand_id AND b.company_id = d.company_id
       INNER JOIN kitchen_dish_availability kda
         ON kda.dish_id = d.id
        AND kda.company_id = d.company_id
        AND kda.kitchen_id = ?
       WHERE d.company_id = ?
         AND d.is_active = TRUE
         AND b.is_active = TRUE
         ${availabilityFilter}
       ORDER BY b.name ASC, d.name ASC`,
      [kitchen.id, kitchen.company_id]
    );

    res.status(200).json({
      kitchenId: kitchen.id,
      kitchenName: kitchen.name,
      companyId: kitchen.company_id,
      dishes: rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        sku: row.sku,
        brandId: row.brand_id,
        brand: row.brand_name,
        pricePaise: Number(row.unit_price),
        unitPrice: Number(row.unit_price),
        currencyCode: row.currency_code,
        available: Boolean(row.is_available),
        unavailableReason: row.unavailable_reason ?? null,
      })),
    });
  });

  // Fetch dish details and server-side price (optionally scoped to a kitchen)
  app.get("/api/dishes/:dishId", (req, res) => {
    const dishId = getParam(req.params.dishId).trim();
    const kitchenId = getQueryString(req.query.kitchenId);

    const dish = db.get<DishRow>(
      `SELECT
         d.id,
         d.company_id,
         d.brand_id,
         b.name AS brand_name,
         d.sku,
         d.name,
         d.description,
         d.unit_price,
         d.currency_code,
         d.is_active
       FROM menu_dishes d
       INNER JOIN brands b
         ON b.id = d.brand_id AND b.company_id = d.company_id
       WHERE d.id = ? AND d.is_active = TRUE AND b.is_active = TRUE`,
      [dishId]
    );

    if (!dish) {
      throw new HttpError(404, "DISH_NOT_FOUND", `Dish not found: ${dishId}.`);
    }

    const basePreparations = db.all<BasePrepRow>(
      `SELECT
         sbp.id,
         sbp.code,
         sbp.name,
         sbp.unit,
         dbp.portion_notes
       FROM dish_base_preparations dbp
       INNER JOIN shared_base_preparations sbp
         ON sbp.id = dbp.base_preparation_id AND sbp.company_id = dbp.company_id
       WHERE dbp.dish_id = ? AND dbp.company_id = ? AND sbp.is_active = TRUE
       ORDER BY sbp.name ASC`,
      [dish.id, dish.company_id]
    );

    const availabilityRows = db.all<{
      kitchen_id: string;
      kitchen_name: string;
      is_available: number;
      unavailable_reason: string | null;
    }>(
      `SELECT
         kda.kitchen_id,
         k.name AS kitchen_name,
         kda.is_available,
         kda.unavailable_reason
       FROM kitchen_dish_availability kda
       INNER JOIN kitchens k
         ON k.id = kda.kitchen_id AND k.company_id = kda.company_id
       WHERE kda.dish_id = ? AND kda.company_id = ?
       ${kitchenId ? "AND kda.kitchen_id = ?" : ""}
       ORDER BY k.name ASC`,
      kitchenId
        ? [dish.id, dish.company_id, kitchenId]
        : [dish.id, dish.company_id]
    );

    res.status(200).json({
      id: dish.id,
      companyId: dish.company_id,
      brandId: dish.brand_id,
      brand: dish.brand_name,
      sku: dish.sku,
      name: dish.name,
      description: dish.description,
      pricePaise: Number(dish.unit_price),
      unitPrice: Number(dish.unit_price),
      currencyCode: dish.currency_code,
      basePreparations: basePreparations.map((bp) => ({
        id: bp.id,
        code: bp.code,
        name: bp.name,
        unit: bp.unit,
        portionNotes: bp.portion_notes,
      })),
      kitchenAvailability: availabilityRows.map((a) => ({
        kitchenId: a.kitchen_id,
        kitchenName: a.kitchen_name,
        available: Boolean(a.is_available),
        unavailableReason: a.unavailable_reason ?? null,
      })),
    });
  });

  // Create an order with multiple items in a single transaction
  app.post("/api/orders", (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const source = body.source ?? body.orderSource ?? body.order_source;
    const kitchenIdRaw = body.kitchenId ?? body.kitchen_id;
    const kitchenId =
      typeof kitchenIdRaw === "string" ? kitchenIdRaw.trim() : "";

    if (!isValidOrderSource(source)) {
      throw new HttpError(
        400,
        "INVALID_ORDER_SOURCE",
        `Order source must be one of: ${ORDER_SOURCES.join(", ")}.`
      );
    }

    if (!kitchenId) {
      throw new HttpError(
        400,
        "INVALID_KITCHEN_ID",
        "A valid kitchenId is required."
      );
    }

    const items = validateItemInputs(body.items);

    const orderId = `ord-${crypto.randomUUID()}`;

    db.transaction(() => {
      const kitchen = db.get<KitchenRow>(
        `SELECT k.id, k.company_id, k.outlet_id, o.name AS outlet_name, k.code, k.name, k.is_active
         FROM kitchens k
         INNER JOIN outlets o ON o.id = k.outlet_id AND o.company_id = k.company_id
         WHERE k.id = ? AND k.is_active = TRUE AND o.is_active = TRUE`,
        [kitchenId]
      );

      if (!kitchen) {
        throw new HttpError(
          404,
          "KITCHEN_NOT_FOUND",
          `Kitchen not found or inactive: ${kitchenId}.`
        );
      }

      const pricedItems: Array<{
        id: string;
        dishId: string;
        quantity: number;
        unitPrice: number;
        itemSubtotal: number;
      }> = [];

      let orderTotal = 0;

      for (const item of items) {
        const dish = db.get<DishRow>(
          `SELECT
             d.id,
             d.company_id,
             d.brand_id,
             b.name AS brand_name,
             d.sku,
             d.name,
             d.description,
             d.unit_price,
             d.currency_code,
             d.is_active,
             kda.is_available,
             kda.unavailable_reason
           FROM menu_dishes d
           INNER JOIN brands b
             ON b.id = d.brand_id AND b.company_id = d.company_id
           LEFT JOIN kitchen_dish_availability kda
             ON kda.dish_id = d.id
            AND kda.company_id = d.company_id
            AND kda.kitchen_id = ?
           WHERE d.id = ? AND d.company_id = ? AND d.is_active = TRUE AND b.is_active = TRUE`,
          [kitchen.id, item.dishId, kitchen.company_id]
        );

        if (!dish) {
          throw new HttpError(
            400,
            "INVALID_DISH_ID",
            `Dish not found or inactive: ${item.dishId}.`
          );
        }

        if (!dish.is_available) {
          throw new HttpError(
            409,
            "DISH_UNAVAILABLE",
            `Dish "${dish.name}" (${dish.id}) is unavailable in kitchen ${kitchen.id}.`
          );
        }

        // Server-authoritative pricing only.
        const serverUnitPrice = Number(dish.unit_price);
        const itemSubtotal = item.quantity * serverUnitPrice;
        orderTotal += itemSubtotal;

        pricedItems.push({
          id: `oi-${crypto.randomUUID()}`,
          dishId: dish.id,
          quantity: item.quantity,
          unitPrice: serverUnitPrice,
          itemSubtotal,
        });
      }

      db.run(
        `INSERT INTO orders (id, company_id, kitchen_id, order_source, order_status, order_total)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          kitchen.company_id,
          kitchen.id,
          source,
          INITIAL_ORDER_STATUS,
          orderTotal,
        ]
      );

      for (const line of pricedItems) {
        db.run(
          `INSERT INTO order_items (id, order_id, dish_id, quantity, unit_price, item_subtotal)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            line.id,
            orderId,
            line.dishId,
            line.quantity,
            line.unitPrice,
            line.itemSubtotal,
          ]
        );
      }
    });

    const created = formatOrderResponse(db, orderId);
    res.status(201).json(created);
  });

  // Add one or more order items to an existing order and recalculate total transactionally
  app.post("/api/orders/:orderId/items", (req, res) => {
    const orderId = getParam(req.params.orderId).trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawItems = Array.isArray(body.items) ? body.items : [body];
    const items = validateItemInputs(rawItems);

    db.transaction(() => {
      const order = db.get<{
        id: string;
        company_id: string;
        kitchen_id: string;
      }>(`SELECT id, company_id, kitchen_id FROM orders WHERE id = ?`, [
        orderId,
      ]);

      if (!order) {
        throw new HttpError(
          404,
          "ORDER_NOT_FOUND",
          `Order not found: ${orderId}.`
        );
      }

      for (const item of items) {
        const existingItem = db.get<{ id: string }>(
          `SELECT id FROM order_items WHERE order_id = ? AND dish_id = ?`,
          [order.id, item.dishId]
        );
        if (existingItem) {
          throw new HttpError(
            409,
            "DUPLICATE_ORDER_ITEM",
            `Dish ${item.dishId} is already in order ${order.id}.`
          );
        }

        const dish = db.get<DishRow>(
          `SELECT
             d.id,
             d.company_id,
             d.brand_id,
             b.name AS brand_name,
             d.sku,
             d.name,
             d.description,
             d.unit_price,
             d.currency_code,
             d.is_active,
             kda.is_available,
             kda.unavailable_reason
           FROM menu_dishes d
           INNER JOIN brands b
             ON b.id = d.brand_id AND b.company_id = d.company_id
           LEFT JOIN kitchen_dish_availability kda
             ON kda.dish_id = d.id
            AND kda.company_id = d.company_id
            AND kda.kitchen_id = ?
           WHERE d.id = ? AND d.company_id = ? AND d.is_active = TRUE AND b.is_active = TRUE`,
          [order.kitchen_id, item.dishId, order.company_id]
        );

        if (!dish) {
          throw new HttpError(
            400,
            "INVALID_DISH_ID",
            `Dish not found or inactive: ${item.dishId}.`
          );
        }

        if (!dish.is_available) {
          throw new HttpError(
            409,
            "DISH_UNAVAILABLE",
            `Dish "${dish.name}" (${dish.id}) is unavailable in kitchen ${order.kitchen_id}.`
          );
        }

        const serverUnitPrice = Number(dish.unit_price);
        const itemSubtotal = item.quantity * serverUnitPrice;

        db.run(
          `INSERT INTO order_items (id, order_id, dish_id, quantity, unit_price, item_subtotal)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            `oi-${crypto.randomUUID()}`,
            order.id,
            dish.id,
            item.quantity,
            serverUnitPrice,
            itemSubtotal,
          ]
        );
      }

      const sumRow = db.get<{ total: number }>(
        `SELECT COALESCE(SUM(item_subtotal), 0) AS total
         FROM order_items
         WHERE order_id = ?`,
        [order.id]
      );
      const updatedTotal = Number(sumRow?.total ?? 0);

      db.run(
        `UPDATE orders
         SET order_total = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [updatedTotal, order.id]
      );
    });

    const updated = formatOrderResponse(db, orderId);
    res.status(200).json(updated);
  });

  // Fetch orders (optional kitchenId / source filter)
  app.get("/api/orders", (req, res) => {
    const kitchenId = getQueryString(req.query.kitchenId);
    const source = getQueryString(req.query.source);

    if (source && !isValidOrderSource(source)) {
      throw new HttpError(
        400,
        "INVALID_ORDER_SOURCE",
        `Order source must be one of: ${ORDER_SOURCES.join(", ")}.`
      );
    }

    const clauses: string[] = [];
    const params: string[] = [];

    if (kitchenId) {
      clauses.push("o.kitchen_id = ?");
      params.push(kitchenId);
    }
    if (source) {
      clauses.push("o.order_source = ?");
      params.push(source);
    }

    const whereClause =
      clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

    const rows = db.all<OrderRow>(
      `SELECT
         o.id,
         o.company_id,
         o.kitchen_id,
         k.name AS kitchen_name,
         o.order_source,
         o.order_status,
         o.order_total,
         o.created_at,
         o.updated_at
       FROM orders o
       INNER JOIN kitchens k ON k.id = o.kitchen_id AND k.company_id = o.company_id
       ${whereClause}
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 100`,
      params
    );

    res.status(200).json({
      orders: rows.map((row) => ({
        orderId: row.id,
        companyId: row.company_id,
        kitchenId: row.kitchen_id,
        kitchenName: row.kitchen_name,
        source: row.order_source,
        status: row.order_status,
        currencyCode: "INR",
        totalPaise: Number(row.order_total),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    });
  });

  // Fetch a single order with all associated items
  app.get("/api/orders/:orderId", (req, res) => {
    const orderId = getParam(req.params.orderId).trim();
    const order = formatOrderResponse(db, orderId);

    if (!order) {
      throw new HttpError(
        404,
        "ORDER_NOT_FOUND",
        `Order not found: ${orderId}.`
      );
    }

    res.status(200).json(order);
  });

  // Handle malformed JSON payloads cleanly
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      "status" in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({
        error: {
          code: "INVALID_JSON",
          message: "Request body contains invalid JSON.",
        },
      });
      return;
    }
    next(err);
  });

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }

    console.error("Unhandled server error:", err);
    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected server error occurred.",
      },
    });
  });

  return app;
}
