output "guardrail_id" {
  value       = aws_bedrock_guardrail.aegis.guardrail_id
  description = "Set as BEDROCK_GUARDRAIL_ID"
}

output "guardrail_arn" {
  value = aws_bedrock_guardrail.aegis.guardrail_arn
}

output "guardrail_version" {
  value       = aws_bedrock_guardrail_version.aegis.version
  description = "Set as BEDROCK_GUARDRAIL_VERSION"
}
