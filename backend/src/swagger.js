import swaggerJsdoc from 'swagger-jsdoc';
import { config } from './config.js';
import { adminTags, adminPaths, adminPathUpdates } from './swaggerAdmin.js';
import { aiHubTags, aiHubPaths, aiHubPathUpdates, aiHubSecuritySchemes } from './swaggerAiHub.js';

// Form fields for creating/updating an article. Kept as plain properties (no allOf/$ref)
// so Swagger UI draws a "Choose file" button for the media field.
const MEDIA_FIELD = {
  type: 'string',
  format: 'binary',
  description: 'One image (JPEG, PNG, WebP, GIF; max 10 MB) or one video (MP4, WebM, MOV; max 100 MB) from the device',
};
const articleFormProperties = {
  title: { type: 'string' },
  content: { type: 'string' },
  categoryId: {
    type: 'string',
    description: 'id of an existing category: copy it from GET /api/v1/learning/categories (create one with POST /api/v1/admin/learning/categories)',
  },
  language: { type: 'string', enum: ['EN', 'RW'] },
  format: { type: 'string', enum: ['ARTICLE', 'VIDEO', 'AUDIO', 'QUIZ'] },
  media: MEDIA_FIELD,
  isLowData: { type: 'boolean' },
  published: { type: 'boolean' },
};

const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'Intyoza SRH Platform API',
    version: config.version,
    description: 'API documentation for the Intyoza platform. Covers Authentication, AI Chat, Learning Hub, Health Connect, Community, and Admin CMS.',
  },
  servers: [
    {
      url: '/',
      description: 'Current Server (Auto-detected)',
    },
    {
      url: 'https://intyoza-backend.onrender.com',
      description: 'Production Server (Render)',
    },
    {
      url: `http://localhost:${config.port}`,
      description: 'Local Development Server',
    },
  ],
  tags: [
    { name: 'Authentication', description: 'User registration, login, Google OAuth, and profile updates' },
    { name: 'AI Chat', description: 'Endpoints for the Intyoza AI assistant' },
    { name: 'Learning Hub', description: 'Articles and categories' },
    { name: 'Myth Buster', description: 'Fact-checking and myth-busting content' },
    { name: 'Health Connect', description: 'Youth-friendly clinics and facilities' },
    { name: 'Community', description: 'Peer support spaces, posts, and comments' },
    { name: 'Professionals', description: 'Callback requests for nurses and counselors' },
    { name: 'Admin', description: 'Protected routes for content management and moderation' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              requestId: { type: 'string' },
            },
          },
        },
      },
      FacilityInput: {
        type: 'object',
        properties: {
          name: { type: 'string', example: 'Kacyiru Health Center' },
          facilityType: { type: 'string', example: 'Health Center' },
          ownership: { type: 'string', enum: ['PUBLIC', 'FAITH_BASED', 'PRIVATE', 'UNKNOWN'] },
          province: { type: 'string', example: 'Kigali City' },
          district: { type: 'string', example: 'Gasabo' },
          sector: { type: 'string', example: 'Kacyiru' },
          cell: { type: 'string', example: 'Kamatamu' },
          address: { type: 'string' },
          latitude: { type: 'number', example: -1.9441 },
          longitude: { type: 'number', example: 30.0619 },
          phone: { type: 'string' },
          openingHours: { type: 'string' },
          isYouthFriendly: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] },
          isIsange: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] },
          showInApp: { type: 'boolean', default: true },
          verifiedAt: { type: 'string', format: 'date-time', nullable: true },
          services: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                serviceName: { type: 'string', example: 'CONTRACEPTION' },
                status: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] },
                costType: { type: 'string', enum: ['FREE', 'SUBSIDIZED', 'PAID', 'UNKNOWN'] },
              },
            },
          },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: { tags: ['System'], summary: 'Health check', responses: { 200: { description: 'Server is running' } } },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Register a new user',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email', example: 'user@example.com' },
                  password: { type: 'string', example: 'Password123!' },
                  ageBand: { type: 'string', enum: ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'] },
                  gender: { type: 'string', enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] },
                  district: { type: 'string' },
                  language: { type: 'string', enum: ['EN', 'RW'] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'User registered successfully' },
          400: { description: 'Validation error' },
          409: { description: 'Email already in use' }
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Login for all users',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email', example: 'user@example.com' },
                  password: { type: 'string', example: 'Password123!' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Login successful, returns user and token' },
          401: { description: 'Invalid credentials' },
        },
      },
    },
    '/api/v1/auth/google': {
      get: {
        tags: ['Authentication'],
        summary: 'Redirect to Google Sign-In',
        security: [],
        responses: {
          302: { description: 'Redirects to Google consent screen' },
        },
      },
    },
    '/api/v1/auth/google/callback': {
      get: {
        tags: ['Authentication'],
        summary: 'Google OAuth callback',
        security: [],
        parameters: [
          { name: 'code', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          302: { description: 'Redirects to frontend with JWT token in query params' },
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Authentication'],
        summary: 'Get the authenticated user profile',
        description: 'Includes the private `fullName` and `phone` fields. They are only ever returned to the user themself. `access` lists what the age level of the user can see (sections and hidden Learning Hub topics), so the app can hide the rest.',
        responses: {
          200: { description: 'Authenticated user details' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/auth/profile': {
      patch: {
        tags: ['Authentication'],
        summary: 'Update user profile (Alias, Full name, Phone, Age, Gender, etc.)',
        description: 'All fields are optional; only the ones sent are changed. `alias` is the nickname shown in the app, which keeps the user anonymous. `fullName` and `phone` are private: they are returned only to the user themself, and shared with professionals only when the user asks for a call back. Send `fullName` or `phone` as null or an empty string to clear it. The old `name` field is still accepted as an alias of `fullName`.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  alias: { type: 'string', minLength: 3, maxLength: 30, pattern: '^[A-Za-z0-9_]{3,30}$', description: 'Nickname used across the app (keeps the user anonymous). Every user gets a random one at sign-up; this changes it. Unique, ignoring case', example: 'BraveLion' },
                  fullName: { type: 'string', nullable: true, maxLength: 100, description: 'Optional real name. Private', example: 'Patrick Ndaziramiye' },
                  phone: { type: 'string', nullable: true, description: 'Optional. 07XXXXXXXX or +2507XXXXXXXX, saved as +2507XXXXXXXX. Private', example: '0788123456' },
                  ageBand: { type: 'string' },
                  gender: { type: 'string' },
                  district: { type: 'string' },
                  language: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Profile updated successfully' },
          400: { description: 'Invalid input (INVALID_INPUT), e.g. fullName over 100 characters, or invalid phone (INVALID_PHONE), or invalid alias (INVALID_ALIAS)' },
          409: { description: 'Alias already taken' },
        },
      },
    },
    '/api/v1/ai/chat': {
      post: {
        tags: ['AI Chat'],
        summary: 'Send a message to the AI SRH assistant (Guests allowed)',
        description: 'Guests can chat, but their history is NOT saved. Authenticated users have their chat stored in the database.',
        security: [], 
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  message: { type: 'string', description: 'The user question or message to the SRH assistant' },
                  sessionId: { type: 'string', description: 'Optional session identifier (only works if authenticated)' },
                  suggestion: { type: 'boolean', description: 'True when the message is a suggested question the user tapped' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'AI response returned' },
          400: { description: 'Invalid message payload' },
          503: { description: 'AI service unreachable' },
        },
      },
    },
    '/api/v1/learning/categories': {
      get: {
        tags: ['Learning Hub'],
        summary: 'Get all learning categories',
        responses: { 200: { description: 'List of categories' } },
      },
    },
    '/api/v1/learning/articles': {
      get: {
        tags: ['Learning Hub'],
        summary: 'Get all learning articles',
        parameters: [
          { name: 'categoryId', in: 'query', schema: { type: 'string' } },
          { name: 'language', in: 'query', schema: { type: 'string', enum: ['EN', 'RW'] } },
          { name: 'isLowData', in: 'query', schema: { type: 'boolean' } },
        ],
        responses: { 200: { description: 'List of articles' } },
      },
    },
    '/api/v1/myths': {
      get: {
        tags: ['Myth Buster'],
        summary: 'Get all myths and facts',
        parameters: [
          { name: 'language', in: 'query', schema: { type: 'string', enum: ['EN', 'RW'] } },
        ],
        responses: { 200: { description: 'List of myths' } },
      },
    },
    '/api/v1/myths/submissions': {
      post: {
        tags: ['Myth Buster'],
        summary: 'Send a myth for the admin team to check (signed-in users)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['mythText'],
                properties: {
                  mythText: { type: 'string', minLength: 5, maxLength: 1000, example: 'You cannot get pregnant the first time you have sex.' },
                  language: { type: 'string', enum: ['EN', 'RW'], default: 'EN' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Myth sent; status is PENDING until an admin answers' },
          400: { description: 'Invalid input' },
          401: { description: 'Not signed in' },
        },
      },
    },
    '/api/v1/myths/submissions/mine': {
      get: {
        tags: ['Myth Buster'],
        summary: 'My sent myths, with the verdict and answer once an admin has replied',
        responses: { 200: { description: 'List of my submissions' }, 401: { description: 'Not signed in' } },
      },
    },
    '/api/v1/learning/articles/{id}/start': {
      post: {
        tags: ['Learning Hub'],
        summary: 'Mark an article as started (signed-in users)',
        description: 'Safe to call more than once; never undoes a completed article.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Progress record' }, 404: { description: 'Article not found' } },
      },
    },
    '/api/v1/learning/articles/{id}/complete': {
      post: {
        tags: ['Learning Hub'],
        summary: 'Mark an article as completed (signed-in users)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Progress record' }, 404: { description: 'Article not found' } },
      },
    },
    '/api/v1/learning/my-progress': {
      get: {
        tags: ['Learning Hub'],
        summary: 'Articles I have started or completed',
        responses: { 200: { description: 'List of progress records with article details' } },
      },
    },
    '/api/v1/facilities': {
      get: {
        tags: ['Health Connect'],
        summary: 'Get youth-friendly health facilities (Public)',
        parameters: [
          { name: 'district', in: 'query', schema: { type: 'string', example: 'Gasabo' } },
          { name: 'province', in: 'query', schema: { type: 'string', example: 'Kigali City' } },
          { name: 'sector', in: 'query', schema: { type: 'string', example: 'Kacyiru' } },
          { name: 'cell', in: 'query', schema: { type: 'string', example: 'Kamatamu' } },
          { name: 'serviceName', in: 'query', schema: { type: 'string', example: 'CONTRACEPTION' } },
          { name: 'isYouthFriendly', in: 'query', schema: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] } },
          { name: 'isIsange', in: 'query', schema: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] } },
        ],
        responses: { 200: { description: 'List of facilities' } },
      },
    },
    '/api/v1/community/spaces': {
      get: {
        tags: ['Community'],
        summary: 'Get community spaces',
        responses: { 200: { description: 'List of spaces' } },
      },
      post: {
        tags: ['Community'],
        summary: 'Create a community space (Admin only usually, but open here for testing)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { 
                  name: { type: 'string', example: 'Young Mothers' }, 
                  description: { type: 'string', example: 'A safe space for young mothers.' },
                  imageUrl: { type: 'string', example: 'https://example.com/community-image.jpg' },
                  moderatorId: { type: 'string', example: 'uuid-of-moderator' }
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Space created' } },
      },
    },
    '/api/v1/community/spaces/{spaceId}/posts': {
      get: {
        tags: ['Community'],
        summary: 'Get posts in a specific space',
        parameters: [{ name: 'spaceId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'List of posts' } },
      },
      post: {
        tags: ['Community'],
        summary: 'Create a post in a space',
        parameters: [{ name: 'spaceId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { content: { type: 'string' } },
              },
            },
          },
        },
        responses: { 201: { description: 'Post created' } },
      },
    },
    '/api/v1/community/report': {
      post: {
        tags: ['Community'],
        summary: 'Report a post or comment',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  postId: { type: 'string' },
                  commentId: { type: 'string' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Report submitted' } },
      },
    },
    '/api/v1/professionals/referrals': {
      post: {
        tags: ['Professionals'],
        summary: 'Request a callback from a health professional',
        description: 'Send `callback: true` to ask for a phone call back. The number is `phone` from the body, or else the phone saved on the profile (400 PHONE_REQUIRED if there is neither). Only for these referrals do professionals see the fullName and phone of the user. Without `callback`, `contactMethod` is required.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  callback: { type: 'boolean', example: true, description: 'Ask for a phone call back' },
                  phone: { type: 'string', example: '0788123456', description: 'Optional with callback; defaults to the profile phone' },
                  contactMethod: { type: 'string', example: '+250788000000', description: 'Required when callback is not true' },
                  topic: { type: 'string', example: 'Contraception' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Referral created' }, 400: { description: 'INVALID_INPUT, INVALID_PHONE or PHONE_REQUIRED' } },
      },
      get: {
        tags: ['Professionals'],
        summary: 'Get my referral requests',
        responses: { 200: { description: 'List of referrals' } },
      },
    },
    '/api/v1/admin/age-policies': {
      get: {
        tags: ['Admin'],
        summary: 'What each age level can see',
        description: 'Returns all five age levels. A level with `configured: false` has not been set up yet and sees everything. Guests and users with no age follow UNKNOWN. Staff (any role other than USER) are never restricted.',
        responses: { 200: { description: '{ policies, sections }' } },
      },
      put: {
        tags: ['Admin'],
        summary: 'Give several age levels the same settings',
        description: 'Same as PUT /admin/age-policies/{ageBand}, for every level in `ageBands` at once. All are saved, or none if the input is invalid.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['ageBands', 'sections'],
                properties: {
                  ageBands: {
                    type: 'array',
                    items: { type: 'string', enum: ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'] },
                    example: ['AGE_20_24', 'AGE_25_PLUS'],
                  },
                  sections: {
                    type: 'array',
                    items: { type: 'string', enum: ['AI_CHAT', 'LEARNING', 'MYTHS', 'COMMUNITY', 'HEALTH_CONNECT', 'PROFESSIONALS'] },
                    example: ['AI_CHAT', 'LEARNING', 'MYTHS', 'COMMUNITY', 'HEALTH_CONNECT', 'PROFESSIONALS'],
                  },
                  hiddenCategoryIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
                  notes: { type: 'string', maxLength: 2000, example: 'Adults: full access' },
                },
              },
            },
          },
        },
        responses: { 200: { description: '{ policies } for the levels saved' }, 400: { description: 'Invalid input' } },
      },
    },
    '/api/v1/admin/age-policies/{ageBand}': {
      put: {
        tags: ['Admin'],
        summary: 'Set what one age level can see',
        description: 'Replaces the settings of the level. Sections left out are blocked for this level (403 AGE_RESTRICTED). Hidden topics disappear from Learning Hub lists, and their articles return 403. Changes apply within seconds.',
        parameters: [{ name: 'ageBand', in: 'path', required: true, schema: { type: 'string', enum: ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'] } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sections'],
                properties: {
                  sections: {
                    type: 'array',
                    items: { type: 'string', enum: ['AI_CHAT', 'LEARNING', 'MYTHS', 'COMMUNITY', 'HEALTH_CONNECT', 'PROFESSIONALS'] },
                    description: 'Sections this age level can use',
                    example: ['AI_CHAT', 'LEARNING', 'MYTHS', 'HEALTH_CONNECT'],
                  },
                  hiddenCategoryIds: { type: 'array', items: { type: 'string', format: 'uuid' }, description: 'Learning Hub topics (category ids) hidden from this level' },
                  notes: { type: 'string', maxLength: 2000, description: 'What this level should see, for the admin team', example: 'Puberty and body basics only' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Settings saved' }, 400: { description: 'Invalid input' } },
      },
    },
    '/api/v1/admin/users': {
      get: {
        tags: ['Admin'],
        summary: 'Get all registered users',
        responses: { 200: { description: 'List of users' } },
      },
    },
    '/api/v1/admin/users/{id}/role': {
      patch: {
        tags: ['Admin'],
        summary: "Change a user's role (e.g. make someone a health reviewer or translator)",
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['role'],
                properties: {
                  role: {
                    type: 'string',
                    enum: ['USER', 'MODERATOR', 'ADMIN', 'HEALTH_REVIEWER', 'TRANSLATOR'],
                    description: 'USER is the learner role',
                    example: 'HEALTH_REVIEWER',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Role changed; applies from the user\'s next request' },
          400: { description: 'Invalid user id or role' },
          404: { description: 'User not found' },
          409: { description: 'An admin cannot change their own role' },
        },
      },
    },
    '/api/v1/admin/learning/categories': {
      post: {
        tags: ['Admin'],
        summary: 'Create a learning category (needed before creating articles)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['slug', 'nameEn', 'nameRw'],
                properties: {
                  slug: { type: 'string', description: 'Lowercase letters, numbers and dashes', example: 'contraception' },
                  nameEn: { type: 'string', example: 'Contraception' },
                  nameRw: { type: 'string', example: 'Kuboneza urubyaro' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Category created; use its id as categoryId when creating articles' },
          400: { description: 'Missing or invalid field' },
          409: { description: 'Slug already in use' },
        },
      },
    },
    '/api/v1/admin/learning/articles': {
      get: {
        tags: ['Admin'],
        summary: 'Get all articles (including unpublished) with learner counts',
        responses: { 200: { description: 'List of articles, each with learnerCount' } },
      },
      post: {
        tags: ['Admin'],
        summary: 'Create a learning article, optionally with an image or video from the device',
        description:
          'The optional "media" file is uploaded to Cloudinary; the article stores its link in mediaUrl and whether it is an IMAGE or VIDEO in mediaType.',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['title', 'content', 'categoryId', 'language'],
                properties: articleFormProperties,
              },
            },
          },
        },
        responses: {
          201: { description: 'Article created' },
          400: { description: 'Invalid input or file type' },
          413: { description: 'File too large' },
          502: { description: 'Cloudinary upload failed' },
        },
      },
    },
    '/api/v1/admin/learning/articles/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Update an article (only the fields sent are changed)',
        description:
          'A new "media" file replaces the current image or video (the old file is deleted from Cloudinary). ' +
          'Set removeMedia to true to remove the image or video without adding a new one.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  ...articleFormProperties,
                  removeMedia: { type: 'boolean', description: 'true removes the current image or video' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Article updated' },
          400: { description: 'Invalid input or file type' },
          404: { description: 'Article not found' },
          413: { description: 'File too large' },
          502: { description: 'Cloudinary upload failed' },
        },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Delete an article (its learner progress is deleted too)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Article deleted' }, 404: { description: 'Article not found' } },
      },
    },
    '/api/v1/admin/learning/articles/{id}/learners': {
      get: {
        tags: ['Admin'],
        summary: 'People learning a given article',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Article, summary counts (total / inProgress / completed) and each learner with status and dates' },
          404: { description: 'Article not found' },
        },
      },
    },
    '/api/v1/admin/myths/submissions': {
      get: {
        tags: ['Admin'],
        summary: 'Myths sent in by users',
        parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['PENDING', 'ANSWERED'] } }],
        responses: { 200: { description: 'List of submissions with the sender and the answering admin' } },
      },
    },
    '/api/v1/admin/myths/submissions/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Answer a user myth: is it true or not, and why',
        description: 'Can be called again to change an earlier answer.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['verdict', 'response'],
                properties: {
                  verdict: { type: 'string', enum: ['TRUE', 'FALSE', 'PARTLY_TRUE'] },
                  response: { type: 'string', maxLength: 5000, example: 'False. Pregnancy can happen any time sperm meets an egg, including the first time.' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Submission answered' }, 400: { description: 'Invalid input' }, 404: { description: 'Submission not found' } },
      },
    },
    '/api/v1/admin/myths': {
      post: {
        tags: ['Admin'],
        summary: 'Create a myth buster entry',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  language: { type: 'string', enum: ['EN', 'RW'] },
                  mythText: { type: 'string' },
                  factText: { type: 'string' },
                  sources: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Myth created' } },
      },
    },
    '/api/v1/admin/facilities': {
      get: {
        tags: ['Admin'],
        summary: 'Get all facilities (including hidden)',
        responses: { 200: { description: 'List of all facilities' } },
      },
      post: {
        tags: ['Admin'],
        summary: 'Create a single health facility',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/FacilityInput' },
            },
          },
        },
        responses: { 201: { description: 'Facility created' } },
      },
    },
    '/api/v1/admin/facilities/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Update a health facility',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/FacilityInput' },
            },
          },
        },
        responses: { 200: { description: 'Facility updated' } },
      },
    },
    '/api/v1/admin/facilities/import': {
      post: {
        tags: ['Admin'],
        summary: 'Bulk import the 625 facilities list',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  facilities: {
                    type: 'array',
                    items: { $ref: '#/components/schemas/FacilityInput' },
                  },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Facilities imported successfully' } },
      },
    },
    '/api/v1/admin/community/spaces/{spaceId}': {
      patch: {
        tags: ['Admin'],
        summary: 'Edit a community space',
        parameters: [{ name: 'spaceId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { 
                  name: { type: 'string' }, 
                  description: { type: 'string' }, 
                  imageUrl: { type: 'string' }, 
                  moderatorId: { type: 'string' },
                  ageGroups: {
                    type: 'array',
                    items: { type: 'string', enum: ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'] },
                    description: 'Age levels that can see this space. Empty list = all ages',
                    example: ['AGE_15_19', 'AGE_20_24'],
                  },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Space updated' } },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Delete a community space',
        parameters: [{ name: 'spaceId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Space deleted' } },
      },
    },
    '/api/v1/admin/community/spaces/{spaceId}/users': {
      get: {
        tags: ['Admin'],
        summary: 'Get users active in a specific community',
        parameters: [{ name: 'spaceId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'List of users' } },
      },
    },
    '/api/v1/admin/community/reports': {
      get: {
        tags: ['Admin'],
        summary: 'Get pending community reports',
        responses: { 200: { description: 'List of pending reports' } },
      },
    },
    '/api/v1/admin/community/reports/{reportId}': {
      patch: {
        tags: ['Admin'],
        summary: 'Resolve or dismiss a report',
        parameters: [{ name: 'reportId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { status: { type: 'string', enum: ['RESOLVED', 'DISMISSED'] } },
              },
            },
          },
        },
        responses: { 200: { description: 'Report updated' } },
      },
    },
    '/api/v1/admin/community/posts/{postId}': {
      delete: {
        tags: ['Admin'],
        summary: 'Delete a reported post entirely',
        parameters: [{ name: 'postId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Post deleted' } },
      },
    },
    '/api/v1/admin/community/comments/{commentId}': {
      delete: {
        tags: ['Admin'],
        summary: 'Delete a reported comment entirely',
        parameters: [{ name: 'commentId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Comment deleted' } },
      },
    },
    '/api/v1/admin/community/posts/{postId}/hide': {
      patch: {
        tags: ['Admin'],
        summary: 'Hide a community post',
        parameters: [{ name: 'postId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Post hidden successfully' } },
      },
    },
    '/api/v1/admin/referrals': {
      get: {
        tags: ['Admin'],
        summary: 'Get all professional referrals',
        responses: { 200: { description: 'List of referrals' } },
      },
    },
    '/api/v1/admin/referrals/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Update a referral status and add notes',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['PENDING', 'CONTACTED', 'RESOLVED', 'CANCELLED'] },
                  notes: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Referral updated' } },
      },
    },
  },
};

// Admin tools, passwords and audience targeting live in swaggerAdmin.js. A method listed there
// replaces the same method here; other methods of the path are kept.
swaggerDefinition.tags.push(...adminTags, ...aiHubTags);
Object.assign(swaggerDefinition.components.securitySchemes, aiHubSecuritySchemes);
// swaggerAiHub.js: AI data management, Learning Hub review / reports / learner API, groups, saved chats
for (const extra of [adminPaths, adminPathUpdates, aiHubPaths, aiHubPathUpdates]) {
  for (const [path, methods] of Object.entries(extra)) {
    swaggerDefinition.paths[path] = { ...(swaggerDefinition.paths[path] || {}), ...methods };
  }
}

export const swaggerSpec = swaggerJsdoc({
  definition: swaggerDefinition,
  apis: [], 
});

export const swaggerUiOptions = {
  explorer: true,
  customSiteTitle: 'Intyoza API Docs',
};