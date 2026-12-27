variable "aws_region" {
  description = "Primary AWS region for S3, API Gateway, Lambda, and DynamoDB."
  type        = string
  default     = "eu-central-1"
}

variable "aws_profile" {
  description = "AWS IAM Identity Center (SSO) CLI profile name."
  type        = string
  default     = "opentabletop-dev"
}

variable "project_name" {
  description = "Short prefix used to name AWS resources."
  type        = string
  default     = "opentabletop"
}

variable "domain_name" {
  description = "Optional custom domain managed in Route 53. Leave empty to use the free CloudFront HTTPS domain."
  type        = string
  default     = "opentabletops.com"
}

variable "lambda_zip_path" {
  description = "Path to the compiled ARM64 Rust Lambda bootstrap zip archive."
  type        = string
  default     = "../target/lambda/opentabletop-signaling/bootstrap.zip"
}

variable "github_repo" {
  description = "GitHub owner/repository allowed to deploy from the main branch via OIDC."
  type        = string
  default     = "amaffiotto/opentabletop.gg"
}

variable "github_oidc_repo_sub" {
  description = "GitHub owner@id/repo@id immutable OIDC subject identifier allowed to deploy from main."
  type        = string
  default     = "amaffiotto@231421723/opentabletop.gg@1512987571"
}

variable "alert_email" {
  description = "Email address receiving downtime, Lambda error, and monthly AWS budget alerts."
  type        = string
  default     = "info@amaffiotto.dev"
}

variable "monthly_budget_usd" {
  description = "Monthly AWS cost budget threshold in USD."
  type        = string
  default     = "5"
}

variable "google_site_verification" {
  description = "Optional Google Search Console DNS TXT verification token for the root domain."
  type        = string
  default     = "google-site-verification=_20xr3_EZLA7oiRvLPOFsJOXpYFT-Wh94koR853jMkw"
}
