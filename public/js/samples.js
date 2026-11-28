// Demo inputs. Every name, number and key below is fictional.
// `mustMask` lists values the deterministic rules alone must catch (used by tests).
export const SAMPLES = [
  {
    id: 'escalation',
    title: 'Angry customer email',
    task: 'reply',
    mustMask: ['maria.lopez@lumen-mail.com', '+1 415-555-0182', '4111 1111 1111 1111'],
    text: `From: Maria Lopez <maria.lopez@lumen-mail.com>
Subject: Charged twice — order #A-77412

Hi,

This is the third time I'm writing. I was charged twice for order #A-77412 on my Visa 4111 1111 1111 1111. I already spoke to Daniel Kim from your billing team on Monday and he promised a refund within 48 hours. Nothing has arrived.

I live at 2209 Juniper Ave, Oakland CA 94611 and the replacement still hasn't shipped either. Call me at +1 415-555-0182 before Friday or I'm filing a chargeback.

Maria Lopez`,
  },
  {
    id: 'incident',
    title: 'Production error log',
    task: 'explain',
    mustMask: ['AKIAIOSFODNN7EXAMPLE', 'postgres://svc_billing:Xr7-pa55w0rd@10.0.12.7:5432/payments', '10.0.12.7'],
    text: `[2026-11-28 02:14:07] ERROR billing-worker-3 job=settle_invoices
botocore.exceptions.ClientError: An error occurred (AccessDenied) when calling the PutObject operation
  bucket=acme-invoices-prod key=2026/11/inv_99812.pdf
  using credentials AKIAIOSFODNN7EXAMPLE (role billing-writer)
[2026-11-28 02:14:07] WARN retrying with fallback DSN postgres://svc_billing:Xr7-pa55w0rd@10.0.12.7:5432/payments
[2026-11-28 02:14:09] ERROR psycopg.OperationalError: connection to server at "10.0.12.7", port 5432 failed: timeout expired
[2026-11-28 02:14:09] FATAL settle_invoices aborted after 3 retries; 412 invoices pending
Owner on call: priya.natarajan@acme.io`,
  },
  {
    id: 'notes',
    title: '1:1 meeting notes',
    task: 'summarize',
    mustMask: ['j.okafor@northwind.co'],
    text: `1:1 with James Okafor — Thursday

- James wants to move from the payments team to platform in Q1. Says he's burnt out by the on-call load.
- Raised that his review score (3/5) felt unfair; wants a second reviewer.
- Agreed: I'll talk to Elena Varga about headcount on platform before Dec 12.
- He'll draft a handover doc for the ledger service.
- Follow up by email: j.okafor@northwind.co`,
  },
];
