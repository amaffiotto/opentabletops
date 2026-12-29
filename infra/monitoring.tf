locals {
  monitored_url = var.domain_name != "" ? "https://${var.domain_name}" : "https://${aws_cloudfront_distribution.web.domain_name}"
}

data "archive_file" "uptime_probe" {
  type        = "zip"
  source_file = "${path.module}/uptime_probe.py"
  output_path = "${path.module}/.terraform/uptime_probe.zip"
}

resource "aws_sns_topic" "alerts" {
  name = "${var.project_name}-alerts"
}

resource "aws_sns_topic_subscription" "alerts_email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_log_group" "uptime_probe" {
  name              = "/aws/lambda/${var.project_name}-uptime-probe"
  retention_in_days = 7
}

resource "aws_iam_role" "uptime_probe" {
  name = "${var.project_name}-uptime-probe"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "lambda.amazonaws.com" }
        Action    = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy" "uptime_probe" {
  name = "${var.project_name}-uptime-probe-policy"
  role = aws_iam_role.uptime_probe.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "${aws_cloudwatch_log_group.uptime_probe.arn}:*"
      },
      {
        Effect = "Allow"
        Action = [
          "cloudwatch:PutMetricData"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "cloudwatch:namespace" = "OpenTableTops/Uptime"
          }
        }
      }
    ]
  })
}

resource "aws_lambda_function" "uptime_probe" {
  function_name    = "${var.project_name}-uptime-probe"
  role             = aws_iam_role.uptime_probe.arn
  runtime          = "python3.12"
  architectures    = ["arm64"]
  handler          = "uptime_probe.handler"
  filename         = data.archive_file.uptime_probe.output_path
  source_code_hash = data.archive_file.uptime_probe.output_base64sha256
  memory_size      = 128
  timeout          = 10

  environment {
    variables = {
      TARGET_URL = local.monitored_url
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.uptime_probe,
    aws_iam_role_policy.uptime_probe
  ]
}

resource "aws_cloudwatch_event_rule" "uptime_schedule" {
  name                = "${var.project_name}-uptime-schedule"
  description         = "Runs the opentabletops.com HTTPS uptime probe every 5 minutes."
  schedule_expression = "rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "uptime_probe" {
  rule      = aws_cloudwatch_event_rule.uptime_schedule.name
  target_id = "uptime-probe-lambda"
  arn       = aws_lambda_function.uptime_probe.arn
}

resource "aws_lambda_permission" "eventbridge_uptime" {
  statement_id  = "AllowEventBridgeUptimeProbe"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.uptime_probe.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.uptime_schedule.arn
}

resource "aws_cloudwatch_metric_alarm" "site_down" {
  alarm_name          = "${var.project_name}-site-down"
  alarm_description   = "Triggers when opentabletops.com fails 2 consecutive 5-minute uptime checks."
  namespace           = "OpenTableTops/Uptime"
  metric_name         = "SiteUp"
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}

resource "aws_cloudwatch_metric_alarm" "signaling_errors" {
  alarm_name          = "${var.project_name}-signaling-errors"
  alarm_description   = "Triggers when the signaling Lambda logs 5 or more errors in 5 minutes."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    FunctionName = aws_lambda_function.signaling.function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "signaling_traffic" {
  alarm_name          = "${var.project_name}-signaling-traffic"
  alarm_description   = "Triggers when the signaling WebSocket handles over 150k messages in an hour."
  namespace           = "AWS/ApiGateway"
  metric_name         = "MessageCount"
  statistic           = "Sum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 150000
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    ApiId = aws_apigatewayv2_api.signaling.id
  }
}

resource "aws_budgets_budget" "monthly_cost" {
  name         = "${var.project_name}-monthly-cost"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}

resource "aws_cloudwatch_dashboard" "ops" {
  dashboard_name = "${var.project_name}-ops"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 6
        height = 5
        properties = {
          title  = "Site Uptime (%)"
          region = var.aws_region
          view   = "singleValue"
          period = 300
          stat   = "Average"
          metrics = [
            ["OpenTableTops/Uptime", "SiteUp", { label = "Uptime (x100%)" }]
          ]
          yAxis = { left = { min = 0, max = 1 } }
        }
      },
      {
        type   = "metric"
        x      = 6
        y      = 0
        width  = 10
        height = 5
        properties = {
          title  = "Uptime History (1 = Up, 0 = Down)"
          region = var.aws_region
          view   = "timeSeries"
          period = 300
          stat   = "Minimum"
          metrics = [
            ["OpenTableTops/Uptime", "SiteUp", { label = "SiteUp" }]
          ]
          yAxis = { left = { min = 0, max = 1.1 } }
        }
      },
      {
        type   = "metric"
        x      = 16
        y      = 0
        width  = 8
        height = 5
        properties = {
          title  = "Response Time (ms)"
          region = var.aws_region
          view   = "timeSeries"
          period = 300
          metrics = [
            ["OpenTableTops/Uptime", "ResponseTimeMs", { stat = "p50", label = "p50" }],
            ["OpenTableTops/Uptime", "ResponseTimeMs", { stat = "p95", label = "p95" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 5
        width  = 12
        height = 6
        properties = {
          title  = "Estimated AWS Monthly Charges (USD)"
          region = "us-east-1"
          view   = "timeSeries"
          period = 21600
          stat   = "Maximum"
          metrics = [
            ["AWS/Billing", "EstimatedCharges", "Currency", "USD", { label = "Total" }],
            ["AWS/Billing", "EstimatedCharges", "ServiceName", "AmazonCloudFront", "Currency", "USD", { label = "CloudFront" }],
            ["AWS/Billing", "EstimatedCharges", "ServiceName", "AmazonRoute53", "Currency", "USD", { label = "Route 53" }],
            ["AWS/Billing", "EstimatedCharges", "ServiceName", "AmazonApiGateway", "Currency", "USD", { label = "API Gateway" }],
            ["AWS/Billing", "EstimatedCharges", "ServiceName", "AWSLambda", "Currency", "USD", { label = "Lambda" }],
            ["AWS/Billing", "EstimatedCharges", "ServiceName", "AmazonDynamoDB", "Currency", "USD", { label = "DynamoDB" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 5
        width  = 12
        height = 6
        properties = {
          title  = "CloudFront Requests & Error Rates"
          region = "us-east-1"
          view   = "timeSeries"
          period = 300
          metrics = [
            ["AWS/CloudFront", "Requests", "DistributionId", aws_cloudfront_distribution.web.id, "Region", "Global", { stat = "Sum", label = "Requests" }],
            ["AWS/CloudFront", "4xxErrorRate", "DistributionId", aws_cloudfront_distribution.web.id, "Region", "Global", { stat = "Average", label = "4xx %", yAxis = "right" }],
            ["AWS/CloudFront", "5xxErrorRate", "DistributionId", aws_cloudfront_distribution.web.id, "Region", "Global", { stat = "Average", label = "5xx %", yAxis = "right" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 11
        width  = 12
        height = 6
        properties = {
          title  = "WebSocket Signaling Traffic"
          region = var.aws_region
          view   = "timeSeries"
          period = 300
          stat   = "Sum"
          metrics = [
            ["AWS/ApiGateway", "ConnectCount", "ApiId", aws_apigatewayv2_api.signaling.id, "Stage", "prod", { label = "Connects" }],
            ["AWS/ApiGateway", "MessageCount", "ApiId", aws_apigatewayv2_api.signaling.id, "Stage", "prod", { label = "Messages" }],
            ["AWS/ApiGateway", "ExecutionError", "ApiId", aws_apigatewayv2_api.signaling.id, "Stage", "prod", { label = "Exec Errors" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 11
        width  = 12
        height = 6
        properties = {
          title  = "Signaling Lambda & DynamoDB"
          region = var.aws_region
          view   = "timeSeries"
          period = 300
          stat   = "Sum"
          metrics = [
            ["AWS/Lambda", "Invocations", "FunctionName", aws_lambda_function.signaling.function_name, { label = "Lambda Invocations" }],
            ["AWS/Lambda", "Errors", "FunctionName", aws_lambda_function.signaling.function_name, { label = "Lambda Errors" }],
            ["AWS/DynamoDB", "ConsumedWriteCapacityUnits", "TableName", aws_dynamodb_table.signaling.name, { label = "DDB Writes" }],
            ["AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", aws_dynamodb_table.signaling.name, { label = "DDB Reads" }]
          ]
        }
      }
    ]
  })
}
