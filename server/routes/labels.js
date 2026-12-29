// @ts-check

import _ from 'lodash';
import i18next from 'i18next';
import { create, findAll, findById, remove, update, validate } from '../lib/labels.js';
import { existsByLabel } from '../lib/tasks.js';

const getLabelId = (req) => Number(req.params.id);
const getFormData = (req) => _.get(req.body, 'data', {});

const findTargetLabelId = (req, reply) => {
  const labelId = getLabelId(req);
  if (!Number.isInteger(labelId)) {
    reply.callNotFound();
    return null;
  }
  return labelId;
};

export default (app) => {
  // Метки доступны только залогиненным пользователям
  const options = (name) => ({ name, preValidation: app.authenticate });

  app
    .get('/labels', options('labels'), async (_req, reply) => {
      const allLabels = await findAll(app.db);
      reply.render('labels/index', { labels: allLabels });
      return reply;
    })
    .get('/labels/new', options('newLabel'), (_req, reply) => {
      reply.render('labels/new', { label: {}, errors: {} });
    })
    .get('/labels/:id/edit', options('editLabel'), async (req, reply) => {
      const labelId = findTargetLabelId(req, reply);
      if (labelId === null) {
        return reply;
      }

      const label = await findById(app.db, labelId);
      if (!label) {
        return reply.callNotFound();
      }

      reply.render('labels/edit', { label, errors: {} });
      return reply;
    })
    .post('/labels', options('createLabel'), async (req, reply) => {
      const data = getFormData(req);
      const errors = await validate(app.db, data);

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.labels.create.error'));
        reply.render('labels/new', { label: data, errors });
        return reply;
      }

      await create(app.db, data);
      req.flash('info', i18next.t('flash.labels.create.success'));
      reply.redirect(app.reverse('labels'));
      return reply;
    })
    .patch('/labels/:id', options('updateLabel'), async (req, reply) => {
      const labelId = findTargetLabelId(req, reply);
      if (labelId === null) {
        return reply;
      }

      const label = await findById(app.db, labelId);
      if (!label) {
        return reply.callNotFound();
      }

      const data = getFormData(req);
      const errors = await validate(app.db, data, { id: labelId });

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.labels.update.error'));
        reply.render('labels/edit', { label: { ...data, id: labelId }, errors });
        return reply;
      }

      await update(app.db, labelId, data);
      req.flash('info', i18next.t('flash.labels.update.success'));
      reply.redirect(app.reverse('labels'));
      return reply;
    })
    .delete('/labels/:id', options('deleteLabel'), async (req, reply) => {
      const labelId = findTargetLabelId(req, reply);
      if (labelId === null) {
        return reply;
      }

      const label = await findById(app.db, labelId);
      if (!label) {
        return reply.callNotFound();
      }

      // метку, связанную хотя бы с одной задачей, удалить нельзя
      if (await existsByLabel(app.db, labelId)) {
        req.flash('error', i18next.t('flash.labels.delete.error'));
        reply.redirect(app.reverse('labels'));
        return reply;
      }

      await remove(app.db, labelId);
      req.flash('info', i18next.t('flash.labels.delete.success'));
      reply.redirect(app.reverse('labels'));
      return reply;
    });
};
