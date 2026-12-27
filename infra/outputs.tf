output "website_url" {
  description = "HTTPS URL of the deployed opentabletops.com web app."
  value       = var.domain_name != "" ? "https://${var.domain_name}" : "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID for cache invalidations."
  value       = aws_cloudfront_distribution.web.id
}

output "s3_bucket_name" {
  description = "Private S3 bucket hosting the static web frontend."
  value       = aws_s3_bucket.web.id
}

output "signaling_ws_url" {
  description = "API Gateway WebSocket signaling URL for WebRTC peer discovery."
  value       = aws_apigatewayv2_stage.prod.invoke_url
}

output "dynamodb_table_name" {
  description = "DynamoDB table storing ephemeral room and connection items."
  value       = aws_dynamodb_table.signaling.name
}

output "github_deploy_role_arn" {
  description = "IAM role ARN assumed by GitHub Actions via OIDC for automatic deploys."
  value       = aws_iam_role.github_deploy.arn
}

output "lambda_function_name" {
  description = "Deployed Rust signaling Lambda function name."
  value       = aws_lambda_function.signaling.function_name
}

output "cloudwatch_dashboard_url" {
  description = "AWS Console URL for the opentabletops.com uptime and cost dashboard."
  value       = "https://${var.aws_region}.console.aws.amazon.com/cloudwatch/home?region=${var.aws_region}#dashboards:name=${aws_cloudwatch_dashboard.ops.dashboard_name}"
}

output "alerts_sns_topic_arn" {
  description = "SNS topic ARN delivering site downtime and Lambda error alerts."
  value       = aws_sns_topic.alerts.arn
}
