import * as cdk from 'aws-cdk-lib/core';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import { Construct } from 'constructs';
import { BlockPublicAccess, Bucket, HttpMethods } from 'aws-cdk-lib/aws-s3';
import { GoFunction } from '@aws-cdk/aws-lambda-go-alpha';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { HttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { AllowedMethods, CachePolicy, Distribution, Function as CfFunction, FunctionCode, FunctionEventType, FunctionRuntime, OriginRequestPolicy, ViewerProtocolPolicy } from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';

export class PictomeInfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const AWS_ACCOUNT_ID = 204801412833

    // Single-table design: profiles (USER#), handle reservations (HANDLE#) and
    // inbox messages (INBOX#) all live here, told apart by their key prefixes.
    const table = new dynamodb.TableV2(this, "table", {
      tableName: "Pictome",
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    const imagesBucket = new Bucket(this, "images", {
      bucketName: `pictome-images-bucket-${AWS_ACCOUNT_ID}`,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      cors: [{
        allowedMethods: [HttpMethods.PUT],
        allowedOrigins: ["*"],
        allowedHeaders: ["*"],
      }],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const fn = new GoFunction(this, "Api", {
      entry: "../api",
      runtime: Runtime.PROVIDED_AL2023,
      architecture: Architecture.ARM_64,
      environment: {
        TABLE_NAME: table.tableName,
        IMAGES_BUCKET: imagesBucket.bucketName,
        CLERK_SECRET_KEY: cdk.SecretValue.secretsManager("pictome/clerk-secret-key").unsafeUnwrap(),
      },
    });
    table.grantReadWriteData(fn);
    imagesBucket.grantReadWrite(fn);


    const api = new HttpApi(this, "HttpApi", {
      defaultIntegration: new HttpLambdaIntegration("ApiIntegration", fn),
    });

    const site = new Bucket(this, "Site", {
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const apiDomain = cdk.Fn.select(2, cdk.Fn.split("/", api.apiEndpoint));

    // Serve index.html for app routes (paths without a file extension) so that
    // deep links like /u/tyler work. Attached only to the S3 behavior, so API
    // responses from /api/* are never rewritten.
    const spaRewrite = new CfFunction(this, "SpaRewrite", {
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromInline(`
        function handler(event) {
          var req = event.request;
          if (req.uri.indexOf('.') === -1) req.uri = '/index.html';
          return req;
        }
      `),
    });

    const dist = new Distribution(this, "Dist", {
      defaultRootObject: "index.html",
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(site),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        functionAssociations: [{
          function: spaRewrite,
          eventType: FunctionEventType.VIEWER_REQUEST,
        }],
      },
      additionalBehaviors: {
        "/api/*": {
          origin: new HttpOrigin(apiDomain),
          allowedMethods: AllowedMethods.ALLOW_ALL,
          cachePolicy: CachePolicy.CACHING_DISABLED,
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          viewerProtocolPolicy: ViewerProtocolPolicy.HTTPS_ONLY
        }
      }
    });

    new BucketDeployment(this, "DeploySite", {
      sources: [Source.asset("../build")],
      destinationBucket: site,
      distribution: dist
    });

    new cdk.CfnOutput(this, "Url", { value: `https://${dist.distributionDomainName}` });
    // For running the Go API locally against the deployed table and bucket.
    new cdk.CfnOutput(this, "TableName", { value: table.tableName });
    new cdk.CfnOutput(this, "ImagesBucketName", { value: imagesBucket.bucketName });
  }
}
