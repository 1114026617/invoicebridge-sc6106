# InvoiceBridge: English Presentation Script

Target duration: 10 minutes 50 seconds. Each speaker has four slides and 3 to 4 minutes. Screenshots and transactions use synthetic data on a local test chain.

| Speaker | Slides | Target time |
| --- | --- | --- |
| Speaker 1 | 1-4 | 3:30 |
| Speaker 2 | 5-8 | 3:35 |
| Speaker 3 | 9-12 | 3:45 |

## Speaker 1

### Slide 1 - InvoiceBridge (45 seconds)

Good morning. We are presenting InvoiceBridge, an accounts receivable financing application for small and medium-sized enterprises. The scenario is simple: a supplier has delivered goods and issued an invoice, but the buyer will pay later. The supplier needs working capital now. Our prototype connects that supplier to a shared funding pool. It records the financing state on a local blockchain, while keeping descriptive invoice details in a database. We will first explain the business problem and architecture, then walk through the supplier and reviewer experience, and finally show the audit trail, tests, and current deployment status. The screenshots in this presentation come from our running local application and use synthetic demo data.

### Slide 2 - The cash-flow gap begins after delivery (55 seconds)

Our target user is a supplier who has already completed a sale but cannot immediately spend the receivable. This is a meaningful problem beyond our own demo. The EU Payment Observatory reports that fifty-two percent of surveyed companies had difficulties because of late payments in 2025. The World Bank Group estimates a four-trillion-dollar MSME financing gap in developing economies. These figures describe broad markets, not the impact of our prototype. We use them to motivate a narrower design question: can a supplier request an advance against a specific invoice, while funders and reviewers see a consistent transaction history? Our success measures are whether the workflow completes, whether repeated financing is blocked, and whether users can understand the resulting state.

### Slide 3 - Four roles share one financing workflow (50 seconds)

The workflow has four main roles. A supplier enters the buyer, invoice number, face value and due date, and requests an advance. An invoice reviewer examines the submitted details and external evidence, then approves an amount or rejects the request. Funders contribute test mUSDC to a pool, and the pool releases an approved advance after any required collateral is posted. The supplier later repays principal and interest; a missed repayment can trigger a default process. An auditor can inspect the chain events from all those steps. The ledger is useful because participants can verify the order and outcome of actions without relying only on one party's private database.

### Slide 4 - The application separates private data from shared state (60 seconds)

This slide shows the system boundary. The React client connects to MetaMask for wallet-based login and transaction signing. The Express API checks requests, serves role-specific data and runs an event indexer. A relational database keeps invoice metadata, such as the buyer name and due date. It can use SQLite locally or PostgreSQL in a future cloud deployment. The EVM contracts keep the shared financing state: loan status, credit tier, collateral, pool shares and event records. The invoice fingerprint links the private database row to the on-chain request without publishing the whole invoice. We chose this split because public chain storage is visible to everyone and costly to update. The next speaker will show how it works in the interface.

## Speaker 2

### Slide 5 - A supplier requests an advance against one invoice (50 seconds)

Here is the supplier screen from the running application. The supplier can enter an advance amount and term, followed by the invoice number, buyer organization, face value and due date. The API validates these fields and stores them for the reviewer. It calculates a normalized fingerprint from the supplier wallet, buyer name and invoice number. That fingerprint becomes the on-chain reference. The contract also enforces financing limits based on the supplier's tier, while the reviewer checks that the approved amount does not exceed the invoice face value. The screenshot shows a new request form and a rejected demo request below it, so we can explain both submission and status feedback on one page.

### Slide 6 - A reviewer makes the financing decision (55 seconds)

The reviewer page shows a pending advance for eighty test mUSDC. Its matching invoice has a face value of one hundred test mUSDC, so the reviewer can see the requested amount in context. The interface also shows the buyer, invoice reference, due date, supplier tier and risk-model status. A reviewer can approve a smaller amount or reject the request with a reason. The credit score does not approve financing by itself. This human check matters because the supplier's invoice details are self-reported, and the current prototype does not verify the buyer or an original document automatically. On-chain roles limit who can approve or disburse an advance, while the indexed ledger records the outcome.

### Slide 7 - Contracts constrain the advance life cycle (55 seconds)

Our smart contracts enforce the core rules even if a client sends a malformed request. LoanManager moves an advance through pending, approved, collateral-posted, active and closed states. It checks the invoiceClaimed mapping so the same fingerprint cannot support a second open advance. When a request is rejected or cancelled before funding, the fingerprint can be used again after correction. Once funds have been disbursed, the reference stays claimed to prevent another advance against that same invoice. CreditRegistry stores the supplier tier; CollateralVault locks any required security; and LendingPool holds lender shares and transfers the advance. These are interacting contracts with several transaction types, including application, approval, deposit, disbursement and repayment.

### Slide 8 - The pool prices capital and absorbs losses in layers (55 seconds)

This is the funder view. A funder deposits test mUSDC and receives shares in the pool. The page reports the position value, immediately withdrawable amount, share price, utilization and first-loss reserve. Withdrawal depends on idle cash, because capital already lent out cannot be withdrawn instantly. When a supplier repays, principal returns to the pool; interest increases value, with a configured part allocated to the reserve. If a supplier defaults, the contract applies a loss waterfall: collateral first, then the reserve, and finally the lender pool if a shortfall remains. The reserve reduces risk but cannot remove it. The screenshot uses synthetic transactions and test tokens only.

## Speaker 3

### Slide 9 - An auditor can trace each state change (50 seconds)

The audit screen makes the shared record usable. The backend indexer reads blockchain events and presents them in a searchable table. An auditor can filter by event type, advance number or wallet address, then inspect the timestamp, details and transaction hash. This helps a reviewer reconstruct whether a request was approved, when collateral was locked, when the pool paid out and how it closed. It also provides a CSV export for further review. The indexed database makes queries convenient, while the underlying contract logs remain the source of truth. The UI is a prototype, but it demonstrates the transparency requirement in the assignment with actual events from the local chain.

### Slide 10 - Controls reduce misuse, while evidence still matters (55 seconds)

The administrator page exposes emergency controls and bounded parameters. Authorized staff can pause new pool deposits or new advances, adjust risk tiers and reserve settings, and manage roles. Existing repayments and permitted withdrawals continue during a pause, so a safety action does not trap users' funds. The key security limitation is also clear. A hash can block reuse of one exact normalized reference, but it cannot prove that an invoice exists. A dishonest supplier might invent a different number. Buyer confirmation, document evidence and legal assignment checks would be necessary before real-world financing. The current arrangement is a recourse advance: the supplier remains responsible for repayment. We treat these as design constraints, not completed controls.

### Slide 11 - Local tests cover the core workflow and failure paths (60 seconds)

We validated the local prototype with automated and end-to-end checks. Fifty-one contract tests pass, covering the loan state machine, permissions, duplicate invoice references, pause behavior and financial accounting. Seventeen backend tests pass, including invoice privacy, input validation and retry behavior. A local end-to-end script completed submission, review, collateral, disbursement and full repayment, then confirmed that the duplicate fingerprint was blocked. The gas report estimates roughly two hundred forty-one thousand gas for applyLoan on the tested configuration. That is gas usage, not a public-network fee or a production benchmark. Our synthetic holdout scoring AUC is 0.6569, which does not establish predictive performance for real businesses. We have not yet measured customer time or cost savings.

### Slide 12 - The prototype works locally; public deployment is next (60 seconds)

To close, InvoiceBridge currently runs as a complete local demonstration. We have a wallet-connected web client, an API and database, interacting contracts, seeded scenarios, tests and an audit view. That is enough to show the intended workflow, but it is not the public deployment required by SC6106. Before final submission, the team needs to deploy this version to a public testnet and cloud host, document the new contract addresses and accessible URL, and repeat the smoke checks there. We would also add buyer confirmation and original invoice evidence before considering a real pilot. Stakeholder testing and legal review are needed to assess actual business value. Our live demonstration path is supplier request, reviewer decision, pool funding and audit trace. Thank you.

## References and delivery notes

- World Bank Group, "MSMEs in Developing Countries Face $4 Trillion Finance Gap" (17 November 2026): https://www.worldbank.org/en/news/press-release/2026/11/17/msmes-in-developing-countries-face-4-trillion-finance-gap
- European Commission, EU Payment Observatory analysis (2026): https://single-market-economy.ec.europa.eu/smes/challenges-and-resilience/late-payment/eu-payment-observatory/observatory-analysis_en
- Project evidence: docs/TESTING.md, docs/gas-report.txt, docs/ARCHITECTURE.md, and the SC6106 project brief.
- Replace Speaker 1, Speaker 2 and Speaker 3 with team members names before presenting. Rehearse at a natural speaking pace and allow for slide transitions.
