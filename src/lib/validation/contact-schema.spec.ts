/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { contactSchema, type ContactFormSchemaType } from '@/lib/validation/contact-schema';

describe('contact-schema', () => {
  const validData: ContactFormSchemaType = {
    firstName: 'Jane',
    lastName: 'Doe',
    email: 'jane@example.com',
    phone: '+1 555-123-4567',
    message: 'I have a question about your label.',
  };

  describe('reason field', () => {
    it('should accept data without a reason', () => {
      const result = contactSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should drop a submitted reason from the parsed data', () => {
      const result = contactSchema.safeParse({ ...validData, reason: 'question' });
      expect(result.data).not.toHaveProperty('reason');
    });
  });

  describe('firstName field', () => {
    it('should accept a valid first name', () => {
      const result = contactSchema.safeParse({ ...validData, firstName: 'A' });
      expect(result.success).toBe(true);
    });

    it('should reject an empty first name', () => {
      const result = contactSchema.safeParse({ ...validData, firstName: '' });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'firstName');
      expect(errors?.[0].message).toBe('First name is required');
    });

    it('should reject a first name exceeding 50 characters', () => {
      const result = contactSchema.safeParse({ ...validData, firstName: 'A'.repeat(51) });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'firstName');
      expect(errors?.[0].message).toBe('First name must be 50 characters or less');
    });

    it('should accept a first name at exactly 50 characters', () => {
      const result = contactSchema.safeParse({ ...validData, firstName: 'A'.repeat(50) });
      expect(result.success).toBe(true);
    });
  });

  describe('lastName field', () => {
    it('should accept a valid last name', () => {
      const result = contactSchema.safeParse({ ...validData, lastName: 'B' });
      expect(result.success).toBe(true);
    });

    it('should reject an empty last name', () => {
      const result = contactSchema.safeParse({ ...validData, lastName: '' });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'lastName');
      expect(errors?.[0].message).toBe('Last name is required');
    });

    it('should reject a last name exceeding 50 characters', () => {
      const result = contactSchema.safeParse({ ...validData, lastName: 'B'.repeat(51) });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'lastName');
      expect(errors?.[0].message).toBe('Last name must be 50 characters or less');
    });
  });

  describe('email field', () => {
    it('should accept a valid email', () => {
      const result = contactSchema.safeParse({ ...validData, email: 'user@example.com' });
      expect(result.success).toBe(true);
    });

    it('should reject an invalid email', () => {
      const result = contactSchema.safeParse({ ...validData, email: 'not-an-email' });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'email');
      expect(errors?.[0].message).toBe('Invalid email address');
    });

    it('should reject an empty email', () => {
      const result = contactSchema.safeParse({ ...validData, email: '' });
      expect(result.success).toBe(false);
    });
  });

  describe('phone field', () => {
    it('should accept a valid phone number', () => {
      const result = contactSchema.safeParse({ ...validData, phone: '+1 555-123-4567' });
      expect(result.success).toBe(true);
    });

    it('should accept an empty phone (optional)', () => {
      const result = contactSchema.safeParse({ ...validData, phone: '' });
      expect(result.success).toBe(true);
    });

    it('should accept undefined phone (optional)', () => {
      const { phone: _, ...dataWithoutPhone } = validData;
      const result = contactSchema.safeParse(dataWithoutPhone);
      expect(result.success).toBe(true);
    });

    it('should reject an invalid phone number', () => {
      const result = contactSchema.safeParse({ ...validData, phone: 'abc-not-a-phone' });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'phone');
      expect(errors?.[0].message).toBe('Invalid phone number');
    });

    it('should accept international phone formats', () => {
      const internationalNumbers = ['+44 20 7946 0958', '+1 212-555-1234', '+61.2.1234.5678'];
      for (const phone of internationalNumbers) {
        const result = contactSchema.safeParse({ ...validData, phone });
        expect(result.success).toBe(true);
      }
    });
  });

  describe('message field', () => {
    it('should accept a valid message', () => {
      const result = contactSchema.safeParse({ ...validData, message: 'A'.repeat(10) });
      expect(result.success).toBe(true);
    });

    it('should reject a message shorter than 10 characters', () => {
      const result = contactSchema.safeParse({ ...validData, message: 'Too short' });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'message');
      expect(errors?.[0].message).toBe('Please provide more detail (at least 10 characters)');
    });

    it('should reject a message exceeding 5000 characters', () => {
      const result = contactSchema.safeParse({ ...validData, message: 'A'.repeat(5001) });
      expect(result.success).toBe(false);
      const errors = result.error?.issues.filter((i) => i.path[0] === 'message');
      expect(errors?.[0].message).toBe('Message must be 5000 characters or less');
    });

    it('should accept a message at exactly 5000 characters', () => {
      const result = contactSchema.safeParse({ ...validData, message: 'A'.repeat(5000) });
      expect(result.success).toBe(true);
    });

    it('should accept a message at exactly 10 characters', () => {
      const result = contactSchema.safeParse({ ...validData, message: 'A'.repeat(10) });
      expect(result.success).toBe(true);
    });
  });

  describe('general field', () => {
    it('should accept general as optional string', () => {
      const result = contactSchema.safeParse({ ...validData, general: 'Some general note' });
      expect(result.success).toBe(true);
    });

    it('should accept undefined general', () => {
      const result = contactSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe('full form validation', () => {
    it('should accept complete valid data', () => {
      const result = contactSchema.safeParse(validData);
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        firstName: validData.firstName,
        lastName: validData.lastName,
        email: validData.email,
        message: validData.message,
      });
    });

    it('should accept minimal valid data (without optional fields)', () => {
      const minimalData = {
        firstName: 'A',
        lastName: 'B',
        email: 'a@b.com',
        message: 'Hello there!',
      };
      const result = contactSchema.safeParse(minimalData);
      expect(result.success).toBe(true);
    });

    it('should reject when multiple required fields are missing', () => {
      const result = contactSchema.safeParse({});
      expect(result.success).toBe(false);
      const fieldNames = result.error?.issues.map((i) => i.path[0]);
      expect(fieldNames).not.toContain('reason');
      expect(fieldNames).toContain('firstName');
      expect(fieldNames).toContain('lastName');
      expect(fieldNames).toContain('email');
      expect(fieldNames).toContain('message');
    });
  });

  describe('type inference', () => {
    it('should correctly infer types from parsed data', () => {
      const result = contactSchema.safeParse(validData);
      expect(result.success).toBe(true);
      const data = result.data as ContactFormSchemaType;
      expect(typeof data.firstName).toBe('string');
      expect(typeof data.lastName).toBe('string');
      expect(typeof data.email).toBe('string');
      expect(typeof data.message).toBe('string');
    });
  });
});
