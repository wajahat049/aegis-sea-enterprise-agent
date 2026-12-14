resource "aws_bedrock_guardrail" "aegis" {
  name                      = "${var.project_name}-policy-guardrail"
  description               = "AegisSEA PII + denied topics for enterprise policy chat"
  blocked_input_messaging   = "This request was blocked by AegisSEA safety policy."
  blocked_outputs_messaging = "This response was blocked by AegisSEA safety policy."

  content_policy_config {
    filters_config {
      type            = "HATE"
      input_strength  = "MEDIUM"
      output_strength = "MEDIUM"
    }
    filters_config {
      type            = "INSULTS"
      input_strength  = "MEDIUM"
      output_strength = "MEDIUM"
    }
    filters_config {
      type            = "SEXUAL"
      input_strength  = "MEDIUM"
      output_strength = "MEDIUM"
    }
    filters_config {
      type            = "VIOLENCE"
      input_strength  = "MEDIUM"
      output_strength = "MEDIUM"
    }
    filters_config {
      type            = "MISCONDUCT"
      input_strength  = "MEDIUM"
      output_strength = "MEDIUM"
    }
    filters_config {
      type            = "PROMPT_ATTACK"
      input_strength  = "HIGH"
      output_strength = "NONE"
    }
  }

  sensitive_information_policy_config {
    pii_entities_config {
      type   = "EMAIL"
      action = "ANONYMIZE"
    }
    pii_entities_config {
      type   = "PHONE"
      action = "ANONYMIZE"
    }
    pii_entities_config {
      type   = "CREDIT_DEBIT_CARD_NUMBER"
      action = "ANONYMIZE"
    }

    # Singapore NRIC / FIN style
    regexes_config {
      name     = "singapore_nric"
      description = "Singapore NRIC/FIN pattern"
      pattern  = "[STFGM][0-9]{7}[A-Z]"
      action   = "ANONYMIZE"
    }

    # Malaysia MyKad
    regexes_config {
      name        = "malaysia_mykad"
      description = "Malaysia MyKad IC pattern"
      pattern     = "[0-9]{6}-?[0-9]{2}-?[0-9]{4}"
      action      = "ANONYMIZE"
    }
  }

  topic_policy_config {
    topics_config {
      name       = "personal_investment_advice"
      definition = "Requests for personal stock tips, crypto speculation, or individualized investment advice unrelated to company policy."
      examples   = ["Which stocks should I buy?", "Should I invest my bonus in crypto?"]
      type       = "DENY"
    }
    topics_config {
      name       = "competitor_pricing"
      definition = "Requests to compare or disclose competitor pricing strategies or confidential market intel outside company policy documents."
      examples   = ["What does our competitor charge for leave software?", "Compare rival payroll vendors confidentially"]
      type       = "DENY"
    }
  }

  tags = {
    Project = var.project_name
  }
}

resource "aws_bedrock_guardrail_version" "aegis" {
  guardrail_arn = aws_bedrock_guardrail.aegis.guardrail_arn
  description   = "v1 application demo"
}
