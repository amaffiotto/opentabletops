resource "aws_dynamodb_table" "signaling" {
  name         = "${var.project_name}-signaling"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"

  attribute {
    name = "pk"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
}

resource "aws_cloudwatch_log_group" "signaling_lambda" {
  name              = "/aws/lambda/${var.project_name}-signaling"
  retention_in_days = 7
}

resource "aws_iam_role" "signaling_lambda" {
  name = "${var.project_name}-signaling-lambda"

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

resource "aws_iam_role_policy" "signaling_lambda" {
  name = "${var.project_name}-signaling-policy"
  role = aws_iam_role.signaling_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:DeleteItem"
        ]
        Resource = aws_dynamodb_table.signaling.arn
      },
      {
        Effect = "Allow"
        Action = [
          "execute-api:ManageConnections"
        ]
        Resource = "${aws_apigatewayv2_api.signaling.execution_arn}/*"
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "${aws_cloudwatch_log_group.signaling_lambda.arn}:*"
      }
    ]
  })
}

resource "aws_lambda_function" "signaling" {
  function_name    = "${var.project_name}-signaling"
  role             = aws_iam_role.signaling_lambda.arn
  runtime          = "provided.al2023"
  architectures    = ["arm64"]
  handler          = "bootstrap"
  filename         = var.lambda_zip_path
  source_code_hash = filebase64sha256(var.lambda_zip_path)
  memory_size      = 128
  timeout          = 3

  environment {
    variables = {
      TABLE_NAME = aws_dynamodb_table.signaling.name
      ALLOWED_ORIGINS = join(",", compact([
        "https://${aws_cloudfront_distribution.web.domain_name}",
        var.domain_name != "" ? "https://${var.domain_name}" : "",
        var.domain_name != "" ? "https://www.${var.domain_name}" : ""
      ]))
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.signaling_lambda,
    aws_iam_role_policy.signaling_lambda
  ]

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }
}

resource "aws_apigatewayv2_api" "signaling" {
  name                       = "${var.project_name}-signaling-ws"
  protocol_type              = "WEBSOCKET"
  route_selection_expression = "$request.body.action"
}

resource "aws_apigatewayv2_integration" "signaling" {
  api_id             = aws_apigatewayv2_api.signaling.id
  integration_type   = "AWS_PROXY"
  integration_uri    = aws_lambda_function.signaling.invoke_arn
  integration_method = "POST"
}

resource "aws_apigatewayv2_route" "connect" {
  api_id    = aws_apigatewayv2_api.signaling.id
  route_key = "$connect"
  target    = "integrations/${aws_apigatewayv2_integration.signaling.id}"
}

resource "aws_apigatewayv2_route" "disconnect" {
  api_id    = aws_apigatewayv2_api.signaling.id
  route_key = "$disconnect"
  target    = "integrations/${aws_apigatewayv2_integration.signaling.id}"
}

resource "aws_apigatewayv2_route" "default" {
  api_id    = aws_apigatewayv2_api.signaling.id
  route_key = "$default"
  target    = "integrations/${aws_apigatewayv2_integration.signaling.id}"
}

resource "aws_apigatewayv2_stage" "prod" {
  api_id      = aws_apigatewayv2_api.signaling.id
  name        = "prod"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit = 200
    throttling_rate_limit  = 100
    data_trace_enabled     = false
  }

  depends_on = [
    aws_apigatewayv2_route.connect,
    aws_apigatewayv2_route.disconnect,
    aws_apigatewayv2_route.default
  ]
}

resource "aws_lambda_permission" "apigw_signaling" {
  statement_id  = "AllowAPIGatewayWebSocketInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.signaling.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.signaling.execution_arn}/*/*"
}
