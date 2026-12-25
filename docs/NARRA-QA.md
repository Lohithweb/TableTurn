# Order creation · independent acceptance
Run the root README instructions. Record the Git commit or ZIP filename, menu count, date, tester, observed results and screenshots. Developer checks do not replace independent QA.

1. In HSR Layout, choose Website. Select two Butter Chicken Rice Bowls and one Paneer Makhani Rice Bowl. Submit once per source. Use Counter, Captain, Table QR and Order desk as labels only. No dine-in workflow is in scope.
2. Verify each new ID, source, kitchen, CREATED status and total against http://127.0.0.1:3003/api/orders/ORDER_ID. Replace ORDER_ID with the receipt ID. Expect ₹620 on the nine-dish sample. For the workbook package use the private checklist.
3. Run `docker compose exec app npm run smoke`. The script writes test orders, submits falsified line prices and totals, compares them with menu prices and rereads saved receipts. Check all four PASS lines. A CREATED → DELIVERED request must return 409 and leave the status unchanged. The test also exercises cancellation and rejects reversal. Cancellation is provisional for QA.
4. Verify switching kitchens with a nonempty cart asks before clearing. Check search, favourites, availability filtering, dish detail, mobile drawer and full receipt. Confirm that unavailable dishes cannot be ordered. Prices are stored in paise.
5. Record any failures with order IDs, input, expected and observed behaviour. Keep workbook details private.
