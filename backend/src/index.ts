
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const company = process.env.COMPANY_ID || "comp-tableturn";
const sources = ["COUNTER", "CAPTAIN", "TABLE_QR", "ORDER_DESK"];
const kitchens = ["HSR", "WHITEFIELD"];

// Provisional local QA policy. No fulfilment or dine-in workflow.
const transitions = new Map<string, string[]>([
  ["CREATED", ["CANCELLED"]],
]);

class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Problem(400, "INVALID_REQUEST", message);
  }
}

type Obj = Record<string, unknown>;

const object = (x: unknown): x is Obj =>
  !!x && typeof x === "object" && !Array.isArray(x);

function parseOrder(input: unknown) {
  check(object(input), "Expected an order object.");

  const { source, kitchenId, items, priceChannel = "OWN_SITE" } = input;

  check(
    priceChannel === "OWN_SITE" || priceChannel === "APPS",
    "Invalid price channel.",
  );

  check(
    typeof source === "string" && sources.includes(source),
    "Invalid order source.",
  );

  check(
    typeof kitchenId === "string" && kitchens.includes(kitchenId),
    "Invalid kitchen.",
  );

  check(
    !("status" in input || "order_status" in input),
    "New orders always start as CREATED.",
  );

  check(
    Array.isArray(items) && items.length > 0 && items.length <= 100,
    "Send 1-100 distinct dishes.",
  );

  const seen = new Set<string>();

  const lines = items.map((item: unknown) => {
    check(object(item), "Invalid dish entry.");

    const { dishId, quantity } = item;

    check(
      typeof dishId === "string" &&
        dishId.trim().length > 0 &&
        dishId.length <= 150,
      "Invalid dish ID.",
    );

    check(!seen.has(dishId), "Duplicate dish. Combine quantities.");
    seen.add(dishId);

    check(
      typeof quantity === "number" &&
        Number.isInteger(quantity) &&
        quantity >= 1 &&
        quantity <= 99,
      "Use a whole quantity from 1 to 99.",
    );

    // Never trust a client price.
    return { dishId, quantity };
  });

  return { source, kitchenId, lines, priceChannel };
}

type Tx = Prisma.TransactionClient;

type Dish = {
  id: string;
  name: string;
  brand: string;
  pricePaise: number;
  appPricePaise: number | null;
  available: boolean;
};

async function menu(tx: Tx, kitchen: string, lock = false) {
  check(kitchens.includes(kitchen), "Unknown kitchen.");

  const active = await tx.$queryRaw<{ id: string }[]>`
    SELECT k.id FROM kitchens k
    JOIN companies c ON c.id=k.company_id
    JOIN outlets o ON o.id=k.outlet_id AND o.company_id=k.company_id
    WHERE c.id=${company} AND k.id=${kitchen}
      AND c.is_active AND k.is_active AND o.is_active
    ${lock ? Prisma.sql`FOR SHARE OF k,c,o` : Prisma.empty}
  `;

  if (!active.length) {
    throw new Problem(404, "KITCHEN_INACTIVE", "Kitchen is unavailable.");
  }

  return tx.$queryRaw<Dish[]>`
    SELECT
      d.id,
      d.name,
      b.name AS brand,
      d.unit_price AS "pricePaise",
      a.is_available AS available,
      d.app_price AS "appPricePaise",
      d.prep_time AS "prepTime",
      ARRAY(
        SELECT bp.name
        FROM dish_base_preparations x
        JOIN shared_base_preparations bp
          ON bp.id=x.base_preparation_id
          AND bp.company_id=x.company_id
        WHERE x.dish_id=d.id
          AND x.company_id=d.company_id
        ORDER BY bp.name
      ) AS bases
    FROM kitchen_dish_availability a
    JOIN menu_dishes d
      ON d.id=a.dish_id AND d.company_id=a.company_id
    JOIN brands b
      ON b.id=d.brand_id AND b.company_id=d.company_id
    WHERE a.company_id=${company}
      AND a.kitchen_id=${kitchen}
      AND b.is_active AND d.is_active
      AND (
        (d.id LIKE 'menu-%') =
        EXISTS (
          SELECT 1
          FROM menu_dishes m
          WHERE m.company_id=a.company_id
            AND m.id LIKE 'menu-%'
        )
      )
    ORDER BY d.id
    ${lock ? Prisma.sql`FOR SHARE OF a,d,b` : Prisma.empty}
  `;
}

async function receipt(tx: Tx, id: string) {
  const row = await tx.orders.findFirst({
    where: {
      id,
      company_id: company,
      kitchen_id: { in: kitchens },
    },
    include: {
      order_items: {
        orderBy: { dish_id: "asc" },
        include: {
          menu_dishes: {
            select: { name: true, company_id: true },
          },
        },
      },
    },
  });

  if (
    !row ||
    row.order_items.some((i) => i.menu_dishes.company_id !== company)
  ) {
    throw new Problem(404, "ORDER_NOT_FOUND", "Order not found.");
  }

  return {
    priceChannel: row.price_channel,
    orderId: row.id,
    source: row.order_source,
    kitchenId: row.kitchen_id,
    status: row.order_status,
    createdAt: row.created_at.toISOString(),
    totalPaise: row.order_total,
    items: row.order_items.map((i) => ({
      dishId: i.dish_id,
      name: i.menu_dishes.name,
      quantity: i.quantity,
      unitPricePaise: i.unit_price,
      lineTotalPaise: i.item_subtotal,
    })),
  };
}

const app = express();

app.disable("x-powered-by");

const origins = new Set(
  [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3003",
    "http://127.0.0.1:3003",
    process.env.FRONTEND_ORIGIN,
  ].filter(Boolean),
);

app.use((req, res, next) => {
  const origin = req.get("origin");

  if (origin && !origins.has(origin)) {
    return next(new Problem(403, "ORIGIN", "Origin not allowed."));
  }

  res.set("Cache-Control", "no-store");
  next();
});

app.use(cors({ origin: true }), express.json({ limit: "32kb" }));

app.get("/health", async (_req, res) => {
  await db.orders.count({ where: { company_id: company } });
  res.json({ status: "ok", database: "postgresql" });
});

app.get("/api/order-sources", (_req, res) => {
  res.json(sources);
});

app.get("/api/kitchens/:kitchenId/dishes", async (req, res) => {
  res.json(await menu(db, req.params.kitchenId));
});

// Recover new tickets and refresh existing ticket statuses.
app.get("/api/kitchens/:kitchenId/orders/recovery", async (req, res) => {
  const kitchenId = req.params.kitchenId;

  check(kitchens.includes(kitchenId), "Unknown kitchen.");

  const afterId = req.query.afterId;

  check(
    afterId === undefined ||
      (typeof afterId === "string" &&
        afterId.trim().length > 0 &&
        afterId.length <= 150),
    "Invalid last received order ID.",
  );

  const knownOrderIdsParam = req.query.knownOrderIds;

  check(
    knownOrderIdsParam === undefined ||
      (typeof knownOrderIdsParam === "string" &&
        knownOrderIdsParam.length <= 30000),
    "Invalid known ticket IDs.",
  );

  const knownOrderIds =
    typeof knownOrderIdsParam === "string"
      ? [...new Set(knownOrderIdsParam.split(",").filter(Boolean))]
      : [];

  check(
    knownOrderIds.length <= 500 &&
      knownOrderIds.every(
        (id) => id.trim().length > 0 && id.length <= 150,
      ),
    "Too many or invalid known ticket IDs.",
  );

  // Validate the last received ticket.
  if (typeof afterId === "string") {
    const foundAnchor = await db.orders.findFirst({
      where: {
        id: afterId,
        company_id: company,
        kitchen_id: kitchenId,
      },
      select: { id: true },
    });

    if (!foundAnchor) {
      throw new Problem(
        404,
        "RECOVERY_ANCHOR_NOT_FOUND",
        "Last received ticket was not found. Refresh the kitchen screen.",
      );
    }
  }

  // PostgreSQL compares both values directly.
  // This avoids JavaScript Date microsecond precision loss.
  const missed =
    typeof afterId === "string"
      ? await db.$queryRaw<{ id: string }[]>`
          SELECT o.id
          FROM orders o
          WHERE o.company_id = ${company}
            AND o.kitchen_id = ${kitchenId}
            AND (o.created_at, o.id) > (
              SELECT a.created_at, a.id
              FROM orders a
              WHERE a.id = ${afterId}
                AND a.company_id = ${company}
                AND a.kitchen_id = ${kitchenId}
            )
          ORDER BY o.created_at ASC, o.id ASC
        `
      : await db.$queryRaw<{ id: string }[]>`
          SELECT o.id
          FROM orders o
          WHERE o.company_id = ${company}
            AND o.kitchen_id = ${kitchenId}
          ORDER BY o.created_at ASC, o.id ASC
        `;

  const newTickets = await Promise.all(
    missed.map((order) => receipt(db, order.id)),
  );

  // Get the latest status for tickets already displayed.
  const existingOrders =
    knownOrderIds.length > 0
      ? await db.orders.findMany({
          where: {
            id: { in: knownOrderIds },
            company_id: company,
            kitchen_id: kitchenId,
          },
          select: { id: true },
        })
      : [];

  const refreshedTickets = await Promise.all(
    existingOrders.map((order) => receipt(db, order.id)),
  );

  res.json({
    newTickets,
    refreshedTickets,
  });
});

app.post("/api/orders", async (req, res) => {
  const { source, kitchenId, lines, priceChannel } = parseOrder(req.body);

  const result = await db.$transaction(async (tx) => {
    const dishes = new Map(
      (await menu(tx, kitchenId, true)).map((d) => [d.id, d]),
    );

    const id = randomUUID();

    const items = lines.map(({ dishId, quantity }) => {
      const dish = dishes.get(dishId);

      if (!dish?.available) {
        throw new Problem(
          409,
          "DISH_UNAVAILABLE",
          "A dish is unavailable in this kitchen. Refresh the menu.",
        );
      }

      const price =
        priceChannel === "APPS" ? dish.appPricePaise : dish.pricePaise;

      if (price === null) {
        throw new Problem(
          409,
          "PRICE_MISSING",
          "App price pending for " + dish.name,
        );
      }

      return {
        id: randomUUID(),
        order_id: id,
        dish_id: dishId,
        quantity,
        unit_price: price,
        item_subtotal: quantity * price,
      };
    });

    const total = items.reduce(
      (acc, i) => acc + i.item_subtotal,
      0,
    );

    check(
      Number.isSafeInteger(total) &&
        total >= 0 &&
        total <= 2147483647,
      "Order total is out of range.",
    );

    await tx.orders.create({
      data: {
        id,
        company_id: company,
        kitchen_id: kitchenId,
        price_channel: priceChannel,
        order_source: source,
        order_status: "CREATED",
        order_total: total,
      },
    });

    await tx.order_items.createMany({ data: items });

    return receipt(tx, id);
  });

  res
    .status(201)
    .location("/api/orders/" + result.orderId)
    .json(result);
});

app.get("/api/orders/:id", async (req, res) => {
  res.json(await receipt(db, req.params.id));
});

app.patch("/api/orders/:id/status", async (req, res) => {
  const id = req.params.id;
  const next = req.body?.status;

  check(
    typeof next === "string" && next.length > 0,
    "Provide a status string.",
  );

  const result = await db.$transaction(async (tx) => {
    const current = await receipt(tx, id);

    if (!transitions.get(current.status)?.includes(next)) {
      throw new Problem(
        409,
        "ILLEGAL_STATUS_CHANGE",
        "Cannot change " + current.status + " to " + next + ".",
      );
    }

    const changed = await tx.orders.updateMany({
      where: {
        id,
        company_id: company,
        order_status: current.status,
      },
      data: {
        order_status: next,
        updated_at: new Date(),
      },
    });

    if (changed.count !== 1) {
      throw new Problem(
        409,
        "STATUS_CONFLICT",
        "Order changed. Refresh before continuing.",
      );
    }

    return receipt(tx, id);
  });

  res.json(result);
});

app.use(express.static(path.resolve(__dirname, "../../frontend/dist")));

app.use((_req, _res, next) =>
  next(new Problem(404, "NOT_FOUND", "Unknown route.")),
);

const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof Problem) {
    res.status(err.status).json({
      code: err.code,
      message: err.message,
    });
    return;
  }

  if (err.status === 400 || err.status === 413 || err.status === 415) {
    res.status(err.status).json({
      code: "INVALID_BODY",
      message: "Check JSON format, encoding and request size.",
    });
    return;
  }

  console.error("Request failed", err.code || err.name);

  res.status(500).json({
    code: "INTERNAL_ERROR",
    message: "Could not complete the request. Check API and database logs.",
  });
};

app.use(errors);

async function start() {
  await db.$connect();
  await db.orders.findFirst({ select: { id: true } });

  const port = Number(process.env.PORT || 3003);

  const server = app.listen(
    port,
    process.env.HOST || "127.0.0.1",
    () => console.log("TableTurn API ready on port " + port),
  );

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () =>
      server.close(() => {
        void db.$disconnect();
      }),
    );
  }
}

start().catch(() => {
  console.error(
    "Startup failed. Check DATABASE_URL and the TableTurn database schema.",
  );
  process.exit(1);
});
