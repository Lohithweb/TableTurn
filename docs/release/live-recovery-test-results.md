\# Live Browser Disconnect/Reconnect Test Results



\*\*Project:\*\* TableTurn  

\*\*Date:\*\* 2 January 2027  

\*\*Environment:\*\* Local Docker application  

\*\*Kitchen:\*\* HSR Layout  

\*\*Test Order ID:\*\* `4abe25a2-d8ed-4e0f-bbce-82fc737bd076`



\## Test Results



| Test | Result | Evidence |

|---|---|---|

| Frontend startup | PASS | Vite server started successfully |

| Backend health | PASS | PostgreSQL health check returned OK |

| Order creation | PASS | Server saved order successfully |

| Server total | PASS | ₹220 |

| Kitchen ticket visibility | PASS | Order appeared in HSR Kitchen Display |

| Kitchen separation | PASS | Test order was not visible in Whitefield |

| Offline detection | PASS | Display showed Offline and preserved tickets |

| Reconnection | PASS | Display returned to Online without manual refresh |

| Ticket preservation | PASS | Existing order remained visible |

| Duplicate observation | PASS | Test order appeared once; ticket count remained 29 |



\## Test Order Details



\- Source: Order desk

\- Channel: Website

\- Kitchen: HSR Layout

\- Item: Butter chicken rice bowl

\- Quantity: 1

\- Server-confirmed total: ₹220

\- Status: CREATED



\## Notes



\- Browser Network throttling was used to simulate an offline connection.

\- The Kitchen Display detected the connection loss.

\- After restoring network connectivity, the display returned to Online automatically.

\- The test order remained visible after reconnection.

\- No duplicate was observed during the manual verification period.

\- This test does not establish behavior under every concurrent recovery or duplicate-submission scenario.



\*\*Overall:\*\* Manual browser disconnect/reconnect verification completed successfully.

