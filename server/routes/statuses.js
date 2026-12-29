// @ts-check

import _ from 'lodash';
import i18next from 'i18next';
import { create, findAll, findById, remove, update, validate } from '../lib/statuses.js';
import { existsByStatus } from '../lib/tasks.js';

const getStatusId = (req) => Number(req.params.id);
const getFormData = (req) => _.get(req.body, 'data', {});

const findTargetStatusId = (req, reply) => {
  const statusId = getStatusId(req);
  if (!Number.isInteger(statusId)) {
    reply.callNotFound();
    return null;
  }
  return statusId;
};

export default (app) => {
  // Статусы доступны только залогиненным пользователям
  const options = (name) => ({ name, preValidation: app.authenticate });

  app
    .get('/statuses', options('statuses'), async (req, reply) => {
      const statuses = await findAll(app.db);
      reply.render('statuses/index', { statuses });
      return reply;
    })
    .get('/statuses/new', options('newStatus'), (_req, reply) => {
      reply.render('statuses/new', { status: {}, errors: {} });
    })
    .get('/statuses/:id/edit', options('editStatus'), async (req, reply) => {
      const statusId = findTargetStatusId(req, reply);
      if (statusId === null) {
        return reply;
      }

      const status = await findById(app.db, statusId);
      if (!status) {
        return reply.callNotFound();
      }

      reply.render('statuses/edit', { status, errors: {} });
      return reply;
    })
    .post('/statuses', options('createStatus'), async (req, reply) => {
      const data = getFormData(req);
      const errors = await validate(app.db, data);

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.statuses.create.error'));
        reply.render('statuses/new', { status: data, errors });
        return reply;
      }

      await create(app.db, data);
      req.flash('info', i18next.t('flash.statuses.create.success'));
      reply.redirect(app.reverse('statuses'));
      return reply;
    })
    .patch('/statuses/:id', options('updateStatus'), async (req, reply) => {
      const statusId = findTargetStatusId(req, reply);
      if (statusId === null) {
        return reply;
      }

      const status = await findById(app.db, statusId);
      if (!status) {
        return reply.callNotFound();
      }

      const data = getFormData(req);
      const errors = await validate(app.db, data, { id: statusId });

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.statuses.update.error'));
        reply.render('statuses/edit', { status: { ...data, id: statusId }, errors });
        return reply;
      }

      await update(app.db, statusId, data);
      req.flash('info', i18next.t('flash.statuses.update.success'));
      reply.redirect(app.reverse('statuses'));
      return reply;
    })
    .delete('/statuses/:id', options('deleteStatus'), async (req, reply) => {
      const statusId = findTargetStatusId(req, reply);
      if (statusId === null) {
        return reply;
      }

      const status = await findById(app.db, statusId);
      if (!status) {
        return reply.callNotFound();
      }

      // статус, связанный хотя бы с одной задачей, удалить нельзя
      if (await existsByStatus(app.db, statusId)) {
        req.flash('error', i18next.t('flash.statuses.delete.error'));
        reply.redirect(app.reverse('statuses'));
        return reply;
      }

      await remove(app.db, statusId);
      req.flash('info', i18next.t('flash.statuses.delete.success'));
      reply.redirect(app.reverse('statuses'));
      return reply;
    });
};
