import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import { BlockPublicAccess, Bucket, HttpMethods } from 'aws-cdk-lib/aws-s3';
import { GoFunction } from '@aws-cdk/aws-lambda-go-alpha';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { HttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { AllowedMethods, CachePolicy, Distribution, Function as CfFunction, FunctionCode, FunctionEventType, FunctionRuntime, OriginRequestPolicy, ViewerProtocolPolicy } from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { AttributeType, TableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { Certificate } from 'aws-cdk-lib/aws-certificatemanager';

export class PictomeInfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const AWS_ACCOUNT_ID = 204801412833

    const usersTable = new TableV2(this, "usersTable", {
      tableName: "users",
      partitionKey: { name: "userId", type: AttributeType.STRING },
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    const handlesTable = new TableV2(this, "handlesTable", {
      tableName: "handles",
      partitionKey: { name: "handle", type: AttributeType.STRING },
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    const messagesTable = new TableV2(this, "messagesTable", {
      tableName: "messages",
      partitionKey: { name: "userId", type: AttributeType.STRING }, // inbox owner
      sortKey: { name: "id", type: AttributeType.STRING },
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    const imagesBucket = new Bucket(this, "images", {
      bucketName: `pictome-images-bucket-${AWS_ACCOUNT_ID}`,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      cors: [{
        allowedMethods: [HttpMethods.PUT, HttpMethods.GET],
        allowedOrigins: ["*"],
        allowedHeaders: ["*"],
      }],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // After `put-secret-value`, set this to the new AWSCURRENT version id.
    // CloudFormation won't update the Lambda when only a resolved secret
    // changes, so the id also goes in CLERK_SECRET_VERSION to force it.
    const clerkSecretVersion = "e9f161de-70a9-4a19-b54b-e8cf7599c9a7";

    const fn = new GoFunction(this, "Api", {
      entry: "../api",
      runtime: Runtime.PROVIDED_AL2023,
      architecture: Architecture.ARM_64,
      environment: {
        USERS_TABLE_NAME: usersTable.tableName,
        HANDLES_TABLE_NAME: handlesTable.tableName,
        MESSAGES_TABLE_NAME: messagesTable.tableName,
        IMAGES_BUCKET: imagesBucket.bucketName,
        CLERK_SECRET_KEY: cdk.SecretValue.secretsManager("pictome/clerk-secret-key", {
          versionId: clerkSecretVersion,
        }).unsafeUnwrap(),
        CLERK_SECRET_VERSION: clerkSecretVersion,
      },
    });

    usersTable.grantReadWriteData(fn);
    handlesTable.grantReadWriteData(fn);
    messagesTable.grantReadWriteData(fn);
    imagesBucket.grantReadWrite(fn);

    const api = new HttpApi(this, "HttpApi", {
      defaultIntegration: new HttpLambdaIntegration("ApiIntegration", fn),
    });

    const site = new Bucket(this, "Site", {
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const apiDomain = cdk.Fn.select(2, cdk.Fn.split("/", api.apiEndpoint));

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

    const cert = Certificate.fromCertificateArn(this, "Cert", "arn:aws:acm:us-east-1:204801412833:certificate/4ad69bd3-5585-4c30-8257-8c522e711af0")

    const dist = new Distribution(this, "Dist", {
      domainNames: ["pictome.fun"],
      certificate: cert,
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
    new cdk.CfnOutput(this, "UsersTableName", { value: usersTable.tableName });
    new cdk.CfnOutput(this, "HandlesTableName", { value: handlesTable.tableName });
    new cdk.CfnOutput(this, "MessagesTableName", { value: messagesTable.tableName });
    new cdk.CfnOutput(this, "ImagesBucketName", { value: imagesBucket.bucketName });
  }
}
