
import { useCallback, useEffect, useRef, useState } from 'react';
import { KITCHENS } from '../kitchens';
import { recoverKitchenOrders } from '../services/api';
import type { KitchenId, OrderReceipt } from '../types/order';

export default function KitchenDisplay() {
  const [kitchenId, setKitchenId] = useState<KitchenId>('HSR');
  const [tickets, setTickets] = useState<OrderReceipt[]>([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const ticketsRef = useRef<OrderReceipt[]>([]);
  const lastReceivedByKitchenRef = useRef<Map<string, string>>(
    new Map(),
  );
  const recoveringKitchensRef = useRef<Set<string>>(new Set());
  const currentKitchenRef = useRef(kitchenId);

  currentKitchenRef.current = kitchenId;

  const recover = useCallback(async () => {
    const requestedKitchen = kitchenId;

    if (!navigator.onLine) {
      setOnline(false);
      setLoading(false);
      return;
    }

    if (recoveringKitchensRef.current.has(requestedKitchen)) {
      return;
    }

    recoveringKitchensRef.current.add(requestedKitchen);

    try {
      const knownOrderIds = ticketsRef.current.map(
        (ticket) => ticket.orderId,
      );

      const result = await recoverKitchenOrders(
        requestedKitchen,
        lastReceivedByKitchenRef.current.get(requestedKitchen),
        knownOrderIds,
      );

      if (currentKitchenRef.current !== requestedKitchen) {
        return;
      }

      const receivedTickets = [
        ...result.newTickets,
        ...result.refreshedTickets,
      ];

      if (receivedTickets.length > 0) {
        const byId = new Map(
          ticketsRef.current.map((ticket) => [
            ticket.orderId,
            ticket,
          ]),
        );

        receivedTickets.forEach((ticket) => {
          byId.set(ticket.orderId, ticket);
        });

        const mergedTickets = Array.from(byId.values()).sort(
          (a, b) => {
            const timeDifference =
              new Date(a.createdAt).getTime() -
              new Date(b.createdAt).getTime();

            return (
              timeDifference ||
              a.orderId.localeCompare(b.orderId)
            );
          },
        );

        ticketsRef.current = mergedTickets;
        setTickets(mergedTickets);
      }

      if (result.newTickets.length > 0) {
        lastReceivedByKitchenRef.current.set(
          requestedKitchen,
          result.newTickets[result.newTickets.length - 1].orderId,
        );
      }

      setError('');
      setOnline(true);
    } catch {
      if (currentKitchenRef.current === requestedKitchen) {
        setError(
          'Unable to recover tickets. Please check your connection.',
        );
        setOnline(navigator.onLine);
      }
    } finally {
      recoveringKitchensRef.current.delete(requestedKitchen);

      if (currentKitchenRef.current === requestedKitchen) {
        setLoading(false);
      }
    }
  }, [kitchenId]);

  useEffect(() => {
    ticketsRef.current = [];
    setTickets([]);
    setLoading(true);
    setError('');

    void recover();

    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void recover();
      }
    }, 5000);

    const handleOnline = () => {
      setOnline(true);
      void recover();
    };

    const handleOffline = () => {
      setOnline(false);
    };

    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine
      ) {
        void recover();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener(
        'visibilitychange',
        handleVisibility,
      );
    };
  }, [kitchenId, recover]);

  return (
    <main className="kitchen-page">
      <header className="kitchen-header">
        <div>
          <p className="eyebrow">TABLETURN · OPERATIONS</p>
          <h1>Kitchen Display</h1>
          <p>Live order recovery and kitchen ticket monitoring</p>
        </div>

        <div
          className={
            online ? 'connection online' : 'connection offline'
          }
        >
          <span />
          {online ? 'Online' : 'Offline'}
        </div>
      </header>

      <section className="kitchen-toolbar">
        <label htmlFor="kitchen-select">Select kitchen</label>

        <select
          id="kitchen-select"
          value={kitchenId}
          onChange={(event) => {
            setKitchenId(event.target.value as KitchenId);
          }}
        >
          {KITCHENS.map((kitchen) => (
            <option key={kitchen.id} value={kitchen.id}>
              {kitchen.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => void recover()}
          disabled={!online || loading}
        >
          Recover tickets
        </button>
      </section>

      <section className="ticket-summary">
        <div>
          <strong>{tickets.length}</strong>
          <span>Recovered tickets</span>
        </div>

        <div>
          <strong>
            {
              tickets.filter(
                (ticket) =>
                  ticket.status.toUpperCase() === 'PENDING',
              ).length
            }
          </strong>
          <span>Pending tickets</span>
        </div>
      </section>

      {!online && (
        <p className="recovery-warning">
          Connection lost. Existing tickets are preserved. Recovery will
          resume when the connection returns.
        </p>
      )}

      {error && (
        <p className="recovery-warning" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p>Loading kitchen tickets...</p>
      ) : tickets.length === 0 ? (
        <div className="empty-tickets">
          <h2>No tickets found</h2>
          <p>New and recovered orders will appear here.</p>
        </div>
      ) : (
        <section className="ticket-list">
          {tickets.map((ticket) => (
            <article className="ticket-card" key={ticket.orderId}>
              <div className="ticket-heading">
                <div>
                  <span className="ticket-source">
                    {ticket.source.replace('_', ' ')}
                  </span>
                  <h2>#{ticket.orderId.slice(0, 8)}</h2>
                </div>

                <span className="ticket-status">
                  {ticket.status}
                </span>
              </div>

              <p className="ticket-time">
                {new Date(ticket.createdAt).toLocaleString()}
              </p>

              <ul>
                {ticket.items.map((item, index) => (
                  <li
                    key={`${ticket.orderId}-${item.dishId}-${index}`}
                  >
                    <span>{item.name}</span>
                    <strong>× {item.quantity}</strong>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
