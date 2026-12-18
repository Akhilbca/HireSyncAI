import request from 'supertest';
import app from '../server';

describe('Hire Sync pipeline & matching guards', () => {
  it('blocks unauthenticated access to /api/v1/jobs', async () => {
    const res = await request(app).get('/api/v1/jobs');
    expect(res.status).toBe(401);
  });

  it('blocks unauthenticated access to /api/v1/candidates', async () => {
    const res = await request(app).get('/api/v1/candidates');
    expect(res.status).toBe(401);
  });

  it('blocks unauthenticated access to /api/v1/applications', async () => {
    const res = await request(app).get('/api/v1/applications');
    expect(res.status).toBe(401);
  });

  it('blocks unauthenticated access to /api/v1/interviews', async () => {
    const res = await request(app).get('/api/v1/interviews');
    expect(res.status).toBe(401);
  });

  it('rejects malformed registration payloads with 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: '123' });
    expect([400, 422]).toContain(res.status);
  });

  it('rejects malformed login payloads with 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: '', password: '' });
    expect([400, 422]).toContain(res.status);
  });

  it('returns 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/v1/non-existent-route');
    expect(res.status).toBe(404);
  });
});