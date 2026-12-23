import test from 'node:test';
import assert from 'node:assert/strict';
import { pushEndpointAllowed } from '../../preview/server/push.mjs';

test('push: aceita endpoints oficiais de Samsung Internet, Android/FCM, Firefox, Apple e Windows', () => {
  assert.equal(pushEndpointAllowed('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(pushEndpointAllowed('https://android.googleapis.com/gcm/send/abc'), true);
  assert.equal(pushEndpointAllowed('https://us-east.push.samsungosp.com/v1/abc'), true);
  assert.equal(pushEndpointAllowed('https://updates.push.services.mozilla.com/wpush/v2/abc'), true);
  assert.equal(pushEndpointAllowed('https://web.push.apple.com/Q123'), true);
  assert.equal(pushEndpointAllowed('https://evil.example.com/push'), false);
  assert.equal(pushEndpointAllowed('http://fcm.googleapis.com/fcm/send/abc'), false);
});
