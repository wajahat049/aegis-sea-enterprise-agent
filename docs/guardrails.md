# Bedrock Guardrails (Terraform)

## Apply

```bash
cd infra
terraform init
terraform apply -var="aws_region=ap-southeast-2"
```

Copy outputs into `.env`:

```bash
GUARDRAILS_MODE=bedrock
BEDROCK_GUARDRAIL_ID=...
BEDROCK_GUARDRAIL_VERSION=...
```

## Local / CI

Keep `GUARDRAILS_MODE=noop` (default). No AWS calls; chat pipeline still runs input/output hooks as no-ops.

## What is configured

- Content filters (hate, insults, sexual, violence, misconduct, prompt attack)
- PII anonymize: email, phone, card
- Custom regex: Singapore NRIC/FIN, Malaysia MyKad
- Denied topics: personal investment advice, competitor pricing
